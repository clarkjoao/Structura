import { create } from "zustand";
import { useDiagramStore } from "@/features/diagram";
import i18n from "@/infrastructure/i18n";
import { buildSystemPrompt } from "./prompt-builder";
import {
  applyJourneyRevision,
  checkJourneyOutline,
  checkJourneyRevision,
  currentJourneyBase,
  currentJourneyOutline,
  journeyRevisionPreviews,
} from "./journey-outline";
import { findChatContext } from "@/features/plugins/chat-context-registry";
import { resolveCapabilities } from "./connections/capabilities";
import { runPluginChatTurn } from "./plugin-chat-turn";
import { toast } from "sonner";
import type { PluginChatPreview } from "@/features/plugins/plugin.types";
import { parseLLMResponse } from "./patch-parser";
import { LLMProviderError, type LLMErrorKind } from "./errors";
import { deriveThreadTitle } from "./llm-storage";
import type {
  AnalysisResponse,
  ChatMessage,
  ChatPart,
  ConversationThread,
  DiagramPatch,
  DiagramThreadState,
  JourneyRevision,
  LLMCompletion,
  LLMConfig,
  LLMConnection,
  PendingNodePreview,
  PendingSuggestion,
} from "./types";
import {
  hydrateChatThreadsCacheFromIdb,
  isChatThreadsHydrated,
  loadConnections,
  loadThreadsForDiagram,
  saveConnections,
  saveThreadsForDiagram,
} from "./llm-storage";
import {
  applyDiagramPatchAction,
  computeGridPositions,
  resolveRef,
  runCatalogReadActions,
} from "./apply-diagram-patch";
import { sendMessage as sendOpenAIMessage } from "./providers/openai";
import { sendMessage as sendAnthropicMessage } from "./providers/anthropic";
import { sendMessage as sendProxyMessage } from "./providers/proxy";
import { sendMessage as sendCustomMessage } from "./providers/custom";
import { modelAdapterFor } from "./agent/model-adapter";
import { runChatAgentTurn } from "./agent/chat-turn";
import { getChatAgentHost } from "./agent/host";

function getResolvedAppLanguage(): string {
  const lng = i18n.resolvedLanguage ?? i18n.language ?? "pt-BR";
  const lower = lng.toLowerCase();
  if (lower.startsWith("pt")) {
    return "pt-BR";
  }
  if (lower.startsWith("en")) {
    return "en";
  }
  return "pt-BR";
}

function buildPatchMessage(locale: string, actionCount: number): string {
  const isPT = locale.toLowerCase().startsWith("pt");
  if (actionCount === 0) {
    return isPT ? "Nenhuma ação proposta." : "No actions proposed.";
  }
  if (actionCount === 1) {
    return isPT ? "Proponho 1 alteração no diagrama." : "I propose 1 diagram change.";
  }
  return isPT
    ? `Proponho ${actionCount} alterações no diagrama.`
    : `I propose ${actionCount} diagram changes.`;
}

function sanitizeMessagesForLLM(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => {
    if (message.role !== "assistant") {
      return message;
    }
    const trimmed = message.content.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
      return message;
    }
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed.mode === "analysis" && typeof parsed.summary === "string") {
        return { ...message, content: parsed.summary };
      }
      if (typeof parsed.message === "string") {
        return { ...message, content: parsed.message };
      }
    } catch (err) {
      console.warn("[llm-store] Failed to parse summary from JSON:", err);
    }
    return { ...message, content: "[previous diagram suggestion]" };
  });
}

function ensureHistoryBoundary(): void {
  useDiagramStore.getState().pushHistoryBoundary();
}

function connectionToConfig(connection: LLMConnection): LLMConfig {
  return {
    mode: connection.mode,
    provider: connection.provider,
    apiKey: connection.apiKey,
    model: connection.model,
    ...(connection.baseUrl ? { baseUrl: connection.baseUrl } : {}),
    ...(connection.authHeader ? { authHeader: connection.authHeader } : {}),
    ...(connection.extraHeaders ? { extraHeaders: connection.extraHeaders } : {}),
    ...(connection.extraParams ? { extraParams: connection.extraParams } : {}),
    ...(connection.preset ? { preset: connection.preset } : {}),
    ...(connection.toolUse !== undefined ? { toolUse: connection.toolUse } : {}),
    ...(connection.imageInput !== undefined ? { imageInput: connection.imageInput } : {}),
    ...(connection.capabilities ? { capabilities: connection.capabilities } : {}),
  };
}

/**
 * A turn that ended in prose with no tool call, on a model whose tool use was only inferred from
 * the endpoint's list (ADR-0019): the model may ignore tools, and the user is told so. Not for a
 * model the user marked or a test confirmed, and not for the first-party defaults.
 */
function missingToolCallHint(
  config: LLMConfig,
  connectionId: string,
  outcome: { content: string; parts: ChatPart[] },
): LLMStoreState["toolHint"] {
  if (outcome.content.trim() === "") return null;
  if (outcome.parts.some((part) => part.type === "tool-call")) return null;
  if (resolveCapabilities(config).toolsSource !== "inferred") return null;
  return { connectionId, model: config.model };
}

function defaultTitleForLanguage(): string {
  const lang = getResolvedAppLanguage();
  const isEN = lang === "en";
  const stamp = new Date().toLocaleDateString(isEN ? "en-US" : "pt-BR", {
    day: "2-digit",
    month: "short",
  });
  return isEN ? `Conversation · ${stamp}` : `Conversa · ${stamp}`;
}

async function executeLLMMessage(
  config: LLMConfig,
  messages: ChatMessage[],
  systemPrompt: string,
  onChunk: (chunk: string) => void,
): Promise<LLMCompletion> {
  if (config.mode === "proxy") {
    return sendProxyMessage(config, messages, systemPrompt, onChunk);
  }
  if (config.provider === "anthropic") {
    return sendAnthropicMessage(config, messages, systemPrompt, onChunk);
  }
  if (config.provider === "custom") {
    return sendCustomMessage(config, messages, systemPrompt, onChunk);
  }
  return sendOpenAIMessage(config, messages, systemPrompt, onChunk);
}

/**
 * Keep / Discard handlers of pending plugin chat replies (API 1.7), by suggestion id. Outside
 * the store state: they are functions, and only messages are persisted.
 */
const pluginSuggestionHandlers = new Map<string, Pick<PluginChatPreview, "keep" | "discard">>();

/** Stops the agent turn that is running (ADR-0018): its model call and its running tool. */
let agentAbort: AbortController | null = null;

export interface LLMStoreState {
  connections: LLMConnection[];
  activeConnectionId: string;
  config: LLMConfig;
  threadsByDiagram: Record<string, DiagramThreadState>;
  activeDiagramId: string | null;
  activeThreadId: string;
  messages: ChatMessage[];
  pendingSuggestions: PendingSuggestion[];
  pendingPreviews: PendingNodePreview[];
  pendingAnalysis: AnalysisResponse | null;
  streamingContent: string | null;
  isLoading: boolean;
  error: LLMErrorKind | null;
  /**
   * Set when an agent turn made no tool call although the model's tool use was only inferred
   * (ADR-0019): the chat then offers to mark the model as not taking tools.
   */
  toolHint: { connectionId: string; model: string } | null;
  dismissToolHint: () => void;
  /** Overrides the active connection's tool use to false: its chat takes the single-shot path. */
  markToolsUnsupported: () => void;
  /** Last IR the generator produced and the validator accepted, kept for inspection. */

  setLLMConfig: (config: LLMConfig) => void;
  setActiveConnection: (id: string) => void;
  createConnection: (draft: Omit<LLMConnection, "id"> & { id?: string }) => LLMConnection;
  updateConnection: (id: string, patch: Partial<LLMConnection>) => void;
  duplicateConnection: (id: string) => LLMConnection | null;
  removeConnection: (id: string) => boolean;

  loadHistoryForDiagram: (diagramId: string) => void;
  switchThread: (threadId: string) => void;
  createThread: (diagramId: string, firstUserMessage?: string) => ConversationThread;
  renameThread: (threadId: string, title: string) => void;
  deleteThread: (threadId: string) => void;
  /**
   * Boot-time hydration: load every diagram's threads from IndexedDB into
   * the in-memory cache once. Idempotent — calling it twice in the same
   * session is a no-op. Safe to call before `loadHistoryForDiagram` so the
   * panel renders synchronously on first paint.
   */
  initChatThreads: () => Promise<void>;

  sendMessage: (userText: string, diagramContext: string) => Promise<void>;
  /**
   * Generates a whole diagram from a natural-language description, through the
   * IR pipeline: prompt -> IR -> validation -> ELK layout -> canvas.
   */
  /**
   * Offers a change already applied to the diagram with Keep / Discard (ADR-0018). `messageId`
   * ties the card to a chat message; without one the change is reviewed on the canvas only.
   */
  addProposal: (preview: PluginChatPreview, messageId?: string) => string;
  /** Stops the agent turn that is running, if one is; what it already drew stays a proposal. */
  stopGeneration: () => void;
  acceptSuggestion: (suggestionId: string) => void;
  /**
   * A request waiting for the chat panel to send it with the diagram's context (a kind's
   * preset, e.g. "Review journey"): queued here, sent when the panel shows.
   */
  queuedPrompt: string | null;
  queuePrompt: (text: string | null) => void;
  /** Ticks or unticks one dependency group of a journey revision (spec guided-assistant-revisions). */
  toggleRevisionGroup: (suggestionId: string, group: string) => void;
  /** Re-reads a pending journey revision's canvas preview against the diagram as it is now. */
  refreshRevisionPreview: (suggestionId: string) => void;
  rejectSuggestion: (suggestionId: string) => void;
  dismissPendingAnalysis: () => void;
  /**
   * @deprecated Replaced by `createThread`. Kept for the panel until Fase 6.
   */
  clearHistory: () => void;
}

function persistActiveThread(state: LLMStoreState): void {
  const { activeDiagramId, activeThreadId, messages, threadsByDiagram } = state;
  if (!activeDiagramId || !activeThreadId) {
    return;
  }
  const entry = threadsByDiagram[activeDiagramId];
  if (!entry) {
    return;
  }
  const updatedThreads = entry.threads.map((thread) =>
    thread.id === activeThreadId
      ? {
          ...thread,
          messages,
          title: deriveThreadTitle(messages) || thread.title,
          updatedAt: Date.now(),
        }
      : thread,
  );
  const nextEntry: DiagramThreadState = {
    threads: updatedThreads,
    activeThreadId: entry.activeThreadId,
  };
  saveThreadsForDiagram(activeDiagramId, nextEntry);
  state.threadsByDiagram = { ...state.threadsByDiagram, [activeDiagramId]: nextEntry };
}

function freshThreadState(): DiagramThreadState {
  return { threads: [], activeThreadId: "" };
}

/**
 * Takes the patch's journey revisions out (spec guided-assistant-revisions): the last
 * one that reads becomes the suggestion's revision; the errors of the others are told back.
 */
function takeJourneyRevision(
  patch: DiagramPatch,
  base: ReturnType<typeof currentJourneyBase>,
): { revision?: JourneyRevision; errors: string[] } {
  const errors: string[] = [];
  let revision: JourneyRevision | undefined;
  for (const action of patch.actions) {
    if (action.type !== "REVISE_JOURNEY") continue;
    const check = checkJourneyRevision(base, action.payload.outline);
    if (check.ok) revision = check.revision;
    else errors.push(...check.errors);
  }
  patch.actions = patch.actions.filter(
    (action) => action.type !== "REVISE_JOURNEY" || action.payload.outline === revision?.outline,
  );
  return { ...(revision && { revision }), errors };
}

/** Removes the patch's journey outlines that do not read against the active diagram; their errors. */
function dropInvalidJourneyOutlines(patch: DiagramPatch): string[] {
  const errors: string[] = [];
  patch.actions = patch.actions.filter((action) => {
    if (action.type !== "ADD_JOURNEY_OUTLINE") return true;
    const check = checkJourneyOutline(action.payload);
    if (check.ok) return true;
    errors.push(...check.errors);
    return false;
  });
  return errors;
}

export const useLLMStore = create<LLMStoreState>((set, get) => {
  const initialConnections = loadConnections();
  const initialConnection =
    initialConnections.connections.find(
      (connection) => connection.id === initialConnections.activeConnectionId,
    ) ?? initialConnections.connections[0];

  if (!initialConnection) {
    throw new Error("loadConnections returned no connections");
  }

  const persistThread = () => persistActiveThread(get());
  /** Marks a suggestion kept or discarded and clears its canvas preview. */
  const settleSuggestion = (suggestionId: string, status: PendingSuggestion["status"]) =>
    set((state) => ({
      pendingSuggestions: state.pendingSuggestions.map((candidate) =>
        candidate.id === suggestionId ? { ...candidate, status } : candidate,
      ),
      pendingPreviews: state.pendingPreviews.filter(
        (pendingPreview) => pendingPreview.suggestionId !== suggestionId,
      ),
    }));
  const setWithPersist = (partial: Partial<LLMStoreState>) => set(partial);
  /**
   * An agent turn can draw into a new diagram and open it (ADR-0018). The conversation is the same
   * one: it moves to the diagram now in view instead of being left on the one it began in, and the
   * panel does not swap it for that diagram's empty thread meanwhile (`loadHistoryForDiagram`).
   */
  const rehomeActiveThread = (diagramId: string): void => {
    const state = get();
    const { activeDiagramId, activeThreadId, messages } = state;
    if (!activeDiagramId || !activeThreadId || activeDiagramId === diagramId) return;
    const from = state.threadsByDiagram[activeDiagramId];
    const thread = from?.threads.find((candidate) => candidate.id === activeThreadId);
    if (!from || !thread) return;
    const remaining = from.threads.filter((candidate) => candidate.id !== thread.id);
    const nextFrom: DiagramThreadState = {
      threads: remaining,
      activeThreadId: remaining[0]?.id ?? "",
    };
    const destination = state.threadsByDiagram[diagramId] ?? loadThreadsForDiagram(diagramId);
    const moved: ConversationThread = {
      ...thread,
      diagramId,
      messages,
      title: deriveThreadTitle(messages) || thread.title,
      updatedAt: Date.now(),
    };
    const nextTo: DiagramThreadState = {
      threads: [moved, ...destination.threads],
      activeThreadId: moved.id,
    };
    saveThreadsForDiagram(activeDiagramId, nextFrom);
    saveThreadsForDiagram(diagramId, nextTo);
    set({
      threadsByDiagram: {
        ...state.threadsByDiagram,
        [activeDiagramId]: nextFrom,
        [diagramId]: nextTo,
      },
      activeDiagramId: diagramId,
    });
  };
  /**
   * Shows a change that is already on the canvas as pending, with Keep / Discard: a plugin's chat
   * reply (API 1.7) and what an agent drew under review (ADR-0018). Returns the suggestion's id.
   */
  const registerProposal = (preview: PluginChatPreview, messageId: string): string => {
    const suggestionId = crypto.randomUUID();
    pluginSuggestionHandlers.set(suggestionId, {
      ...(preview.keep ? { keep: preview.keep } : {}),
      ...(preview.discard ? { discard: preview.discard } : {}),
    });
    set((current) => ({
      pendingSuggestions: [
        ...current.pendingSuggestions,
        {
          id: suggestionId,
          messageId,
          patch: { id: suggestionId, description: preview.title, actions: [] },
          status: "pending",
        },
      ],
      pendingPreviews: [
        ...current.pendingPreviews,
        {
          suggestionId,
          nodeIds: [...preview.componentIds],
          edgeIds: [...preview.connectionIds],
          focus: true,
          discardable: !!preview.discard,
        },
      ],
    }));
    return suggestionId;
  };

  return {
    connections: initialConnections.connections,
    activeConnectionId: initialConnection.id,
    config: connectionToConfig(initialConnection),
    threadsByDiagram: {},
    activeDiagramId: null,
    activeThreadId: "",
    messages: [],
    pendingSuggestions: [],
    pendingPreviews: [],
    pendingAnalysis: null,
    streamingContent: null,
    isLoading: false,
    error: null,
    queuedPrompt: null,
    queuePrompt: (text) => set({ queuedPrompt: text }),
    toolHint: null,
    dismissToolHint: () => set({ toolHint: null }),
    markToolsUnsupported: () => {
      const { activeConnectionId, updateConnection } = get();
      updateConnection(activeConnectionId, { toolUse: false });
      set({ toolHint: null });
    },

    setLLMConfig: (config) => {
      const { activeConnectionId, connections } = get();
      const updated: LLMConnection[] = connections.map((connection) =>
        connection.id === activeConnectionId
          ? {
              ...connection,
              mode: config.mode,
              provider: config.provider,
              apiKey: config.apiKey,
              model: config.model,
              ...(config.baseUrl !== undefined ? { baseUrl: config.baseUrl } : {}),
              ...(config.authHeader !== undefined ? { authHeader: config.authHeader } : {}),
              ...(config.extraHeaders !== undefined ? { extraHeaders: config.extraHeaders } : {}),
              ...(config.extraParams !== undefined ? { extraParams: config.extraParams } : {}),
              ...(config.toolUse !== undefined ? { toolUse: config.toolUse } : {}),
              ...(config.imageInput !== undefined ? { imageInput: config.imageInput } : {}),
              ...(config.preset !== undefined ? { preset: config.preset } : {}),
              ...(config.capabilities !== undefined ? { capabilities: config.capabilities } : {}),
            }
          : connection,
      );
      saveConnections({ connections: updated, activeConnectionId });
      set({ connections: updated, config });
    },

    setActiveConnection: (id) => {
      const next = get().connections.find((connection) => connection.id === id);
      if (!next) {
        return;
      }
      saveConnections({ connections: get().connections, activeConnectionId: id });
      set({ activeConnectionId: id, config: connectionToConfig(next), toolHint: null });
    },

    createConnection: (draft) => {
      const id = draft.id ?? crypto.randomUUID();
      const connection: LLMConnection = { ...draft, id };
      const updated = [...get().connections, connection];
      saveConnections({ connections: updated, activeConnectionId: id });
      set({
        connections: updated,
        activeConnectionId: id,
        config: connectionToConfig(connection),
      });
      return connection;
    },

    updateConnection: (id, patch) => {
      const updated: LLMConnection[] = get().connections.map((connection) =>
        connection.id === id ? { ...connection, ...patch, id } : connection,
      );
      saveConnections({ connections: updated, activeConnectionId: get().activeConnectionId });
      const isActive = get().activeConnectionId === id;
      set({
        connections: updated,
        ...(isActive
          ? {
              config: connectionToConfig(
                updated.find((candidate) => candidate.id === id) as LLMConnection,
              ),
            }
          : {}),
      });
    },

    duplicateConnection: (id) => {
      const source = get().connections.find((connection) => connection.id === id);
      if (!source) {
        return null;
      }
      const isPt = getResolvedAppLanguage().startsWith("pt");
      const duplicate: LLMConnection = {
        ...source,
        id: crypto.randomUUID(),
        name: `${source.name}${isPt ? " (cópia)" : " (copy)"}`,
      };
      const updated = [...get().connections, duplicate];
      saveConnections({ connections: updated, activeConnectionId: get().activeConnectionId });
      set({ connections: updated });
      return duplicate;
    },

    removeConnection: (id) => {
      const { connections, activeConnectionId } = get();
      if (id === activeConnectionId) {
        return false;
      }
      const updated = connections.filter((connection) => connection.id !== id);
      if (updated.length === 0) {
        const fallback: LLMConnection = {
          id: crypto.randomUUID(),
          name: "Default",
          mode: "proxy",
          provider: "openai",
          apiKey: "",
          model: "gpt-4o-mini",
        };
        updated.push(fallback);
        saveConnections({ connections: updated, activeConnectionId: fallback.id });
        set({
          connections: updated,
          activeConnectionId: fallback.id,
          config: connectionToConfig(fallback),
        });
        return true;
      }
      saveConnections({ connections: updated, activeConnectionId });
      set({ connections: updated });
      return true;
    },

    loadHistoryForDiagram: (diagramId) => {
      // While an agent turn runs, the diagram it opens does not take the conversation with it.
      if (agentAbort !== null) return;
      const state = loadThreadsForDiagram(diagramId);
      const threads = state.threads;
      const activeThreadId =
        threads.find((thread) => thread.id === state.activeThreadId)?.id ?? threads[0]?.id ?? "";
      const activeThread = threads.find((thread) => thread.id === activeThreadId);
      setWithPersist({
        threadsByDiagram: {
          ...get().threadsByDiagram,
          [diagramId]: { threads, activeThreadId },
        },
        activeDiagramId: diagramId,
        activeThreadId,
        messages: activeThread?.messages ?? [],
        pendingSuggestions: [],
        pendingPreviews: [],
        pendingAnalysis: null,
        streamingContent: null,
        error: null,
      });
    },

    switchThread: (threadId) => {
      const { activeDiagramId, threadsByDiagram } = get();
      if (!activeDiagramId) {
        return;
      }
      const entry = threadsByDiagram[activeDiagramId] ?? freshThreadState();
      const thread = entry.threads.find((candidate) => candidate.id === threadId);
      if (!thread) {
        return;
      }
      const nextEntry: DiagramThreadState = { threads: entry.threads, activeThreadId: threadId };
      setWithPersist({
        threadsByDiagram: { ...threadsByDiagram, [activeDiagramId]: nextEntry },
        activeThreadId: threadId,
        messages: thread.messages,
        pendingSuggestions: [],
        pendingPreviews: [],
        pendingAnalysis: null,
        streamingContent: null,
        error: null,
      });
    },

    createThread: (diagramId, firstUserMessage) => {
      const draft: ConversationThread = {
        id: crypto.randomUUID(),
        diagramId,
        title:
          deriveThreadTitle([
            {
              id: "seed",
              role: "user",
              content: firstUserMessage ?? "",
              timestamp: Date.now(),
            },
          ]) || defaultTitleForLanguage(),
        messages: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const previous = get().threadsByDiagram[diagramId] ?? freshThreadState();
      const entry: DiagramThreadState = {
        threads: [...previous.threads, draft],
        activeThreadId: draft.id,
      };
      saveThreadsForDiagram(diagramId, entry);
      setWithPersist({
        threadsByDiagram: { ...get().threadsByDiagram, [diagramId]: entry },
        activeDiagramId: diagramId,
        activeThreadId: draft.id,
        messages: [],
        pendingSuggestions: [],
        pendingPreviews: [],
        pendingAnalysis: null,
        streamingContent: null,
        error: null,
      });
      return draft;
    },

    renameThread: (threadId, title) => {
      const { activeDiagramId, threadsByDiagram } = get();
      if (!activeDiagramId) {
        return;
      }
      const entry = threadsByDiagram[activeDiagramId];
      if (!entry) {
        return;
      }
      const updatedThreads = entry.threads.map((thread) =>
        thread.id === threadId ? { ...thread, title } : thread,
      );
      const nextEntry: DiagramThreadState = {
        threads: updatedThreads,
        activeThreadId: entry.activeThreadId,
      };
      saveThreadsForDiagram(activeDiagramId, nextEntry);
      setWithPersist({
        threadsByDiagram: { ...threadsByDiagram, [activeDiagramId]: nextEntry },
      });
    },

    deleteThread: (threadId) => {
      const { activeDiagramId, threadsByDiagram } = get();
      if (!activeDiagramId) {
        return;
      }
      const entry = threadsByDiagram[activeDiagramId];
      if (!entry) {
        return;
      }
      const remaining = entry.threads.filter((thread) => thread.id !== threadId);
      if (remaining.length === 0) {
        // Last thread in this diagram: don't call createThread (it would
        // re-read `entry.threads` and reintroduce the thread we just filtered
        // out). Inline the replacement to keep storage and memory consistent.
        const fallback: ConversationThread = {
          id: crypto.randomUUID(),
          diagramId: activeDiagramId,
          title: defaultTitleForLanguage(),
          messages: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        const nextEntry: DiagramThreadState = {
          threads: [fallback],
          activeThreadId: fallback.id,
        };
        saveThreadsForDiagram(activeDiagramId, nextEntry);
        setWithPersist({
          threadsByDiagram: { ...threadsByDiagram, [activeDiagramId]: nextEntry },
          activeDiagramId,
          activeThreadId: fallback.id,
          messages: [],
          pendingSuggestions: [],
          pendingPreviews: [],
          pendingAnalysis: null,
          streamingContent: null,
          error: null,
        });
        return;
      }
      const wasActive = entry.activeThreadId === threadId;
      const nextActiveId = wasActive ? remaining[remaining.length - 1]!.id : entry.activeThreadId;
      const nextEntry: DiagramThreadState = { threads: remaining, activeThreadId: nextActiveId };
      saveThreadsForDiagram(activeDiagramId, nextEntry);
      setWithPersist({
        threadsByDiagram: { ...threadsByDiagram, [activeDiagramId]: nextEntry },
        activeThreadId: nextActiveId,
        ...(wasActive
          ? {
              messages: remaining.find((thread) => thread.id === nextActiveId)?.messages ?? [],
              pendingSuggestions: [],
              pendingPreviews: [],
              pendingAnalysis: null,
              streamingContent: null,
              error: null,
            }
          : {}),
      });
    },

    initChatThreads: () => hydrateChatThreadsCacheFromIdb(),

    sendMessage: async (userText, diagramContext) => {
      if (!userText.trim()) {
        return;
      }
      const state = get();

      // If hydration hasn't run yet (panel mounted before App shell's
      // useEffect), kick it off so the next call to `loadThreadsForDiagram`
      // hits the cache.
      if (!isChatThreadsHydrated()) {
        void hydrateChatThreadsCacheFromIdb();
      }

      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: userText.trim(),
        timestamp: Date.now(),
      };
      const outgoingMessages = [...state.messages, userMessage];
      const assistantMessageId = crypto.randomUUID();
      const placeholderMessage: ChatMessage = {
        id: assistantMessageId,
        role: "assistant",
        content: "",
        timestamp: Date.now(),
      };
      set({
        messages: [...outgoingMessages, placeholderMessage],
        streamingContent: "",
        isLoading: true,
        error: null,
        toolHint: null,
      });

      try {
        // A plugin that owns this diagram (API 1.6, e.g. one bound to YAML) answers instead.
        const activeDiagramId = useDiagramStore.getState().activeDiagramId;
        const pluginContext = activeDiagramId ? findChatContext(activeDiagramId) : null;
        if (pluginContext && activeDiagramId) {
          const setAssistant = (content: string) =>
            set((current) => ({
              messages: current.messages.map((message) =>
                message.id === assistantMessageId ? { ...message, content } : message,
              ),
            }));
          // One pending plugin reply at a time: discarding an older one would revert newer ones.
          for (const suggestion of get().pendingSuggestions) {
            if (suggestion.status === "pending" && pluginSuggestionHandlers.has(suggestion.id)) {
              get().acceptSuggestion(suggestion.id);
            }
          }
          const result = await runPluginChatTurn({
            context: pluginContext,
            diagramId: activeDiagramId,
            locale: getResolvedAppLanguage().startsWith("pt") ? "pt-BR" : "en",
            history: sanitizeMessagesForLLM(outgoingMessages),
            send: (messages, systemPrompt, onChunk) =>
              executeLLMMessage(state.config, messages, systemPrompt, onChunk),
            onText: (text) => {
              set({ streamingContent: text });
              setAssistant(text);
            },
          });
          setAssistant(result.reply);
          const preview = result.preview;
          if (preview) registerProposal(preview, assistantMessageId);
          set({ streamingContent: null, isLoading: false, error: null, pendingAnalysis: null });
          persistThread();
          return;
        }

        // The agent path (ADR-0018): when the app has a host API for the chat and the model takes
        // tool calls, the reply is a loop that draws through the tools. Otherwise, as it always was.
        const agentHost = getChatAgentHost();
        const agentAdapter = agentHost ? modelAdapterFor(state.config) : null;
        if (agentHost && agentAdapter) {
          const controller = new AbortController();
          agentAbort = controller;
          try {
            const outcome = await runChatAgentTurn({
              adapter: agentAdapter,
              host: agentHost,
              locale: getResolvedAppLanguage().startsWith("pt") ? "pt-BR" : "en",
              thread: sanitizeMessagesForLLM(outgoingMessages),
              signal: controller.signal,
              onUpdate: ({ parts, content }) =>
                set((current) => ({
                  streamingContent: content,
                  messages: current.messages.map((message) =>
                    message.id === assistantMessageId ? { ...message, content, parts } : message,
                  ),
                })),
            });
            set((current) => ({
              messages: current.messages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      content: outcome.content,
                      parts: outcome.parts,
                      usage: outcome.usage,
                    }
                  : message,
              ),
              pendingAnalysis: null,
              streamingContent: null,
              isLoading: false,
              error: null,
              toolHint: missingToolCallHint(state.config, state.activeConnectionId, outcome),
            }));
            persistThread();
            return;
          } finally {
            if (agentAbort === controller) agentAbort = null;
            // The conversation follows the diagram the agent left in view.
            const inView = useDiagramStore.getState().activeDiagramId;
            if (inView) rehomeActiveThread(inView);
          }
        }

        // The journey with handles, kept for the turn: a revision is read against it.
        const journeyBase = currentJourneyBase();
        const systemPrompt = buildSystemPrompt(
          diagramContext,
          getResolvedAppLanguage(),
          currentJourneyOutline(journeyBase),
        );
        const sanitizedMessages = sanitizeMessagesForLLM(outgoingMessages);
        let fullResponse = "";
        const { text: rawAssistantResponse } = await executeLLMMessage(
          state.config,
          sanitizedMessages,
          systemPrompt,
          (chunk) => {
            fullResponse += chunk;
            const trimmedAccumulated = fullResponse.trim();
            const looksLikeJsonEnvelope = trimmedAccumulated.startsWith("{");
            set((streamingState) => ({
              streamingContent: fullResponse,
              messages: streamingState.messages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      content: looksLikeJsonEnvelope ? "" : fullResponse,
                    }
                  : message,
              ),
            }));
          },
        );
        const parsedResponse = parseLLMResponse(rawAssistantResponse);
        // An outline that does not read changes nothing: dropped, its errors told back.
        const outlineErrors =
          parsedResponse.kind === "patch" && parsedResponse.patch
            ? dropInvalidJourneyOutlines(parsedResponse.patch)
            : [];
        const taken =
          parsedResponse.kind === "patch" && parsedResponse.patch
            ? takeJourneyRevision(parsedResponse.patch, journeyBase)
            : { errors: [] };
        outlineErrors.push(...taken.errors);

        if (parsedResponse.kind === "analysis") {
          set({
            messages: get().messages.map((message) =>
              message.id === assistantMessageId
                ? { ...message, content: parsedResponse.analysis.summary }
                : message,
            ),
            pendingAnalysis: parsedResponse.analysis,
            streamingContent: null,
            isLoading: false,
            error: null,
          });
          persistThread();
          return;
        }

        const nextSuggestions = [...get().pendingSuggestions];
        const nextPreviews = [...get().pendingPreviews];
        const catalogToolResults: unknown[] = [];
        if (parsedResponse.kind === "patch" && parsedResponse.patch) {
          const suggestion: PendingSuggestion = {
            id: crypto.randomUUID(),
            messageId: assistantMessageId,
            patch: parsedResponse.patch,
            status: "pending",
            ...(taken.revision && { revision: taken.revision }),
          };
          nextSuggestions.push(suggestion);
          if (suggestion.revision)
            nextPreviews.push(...journeyRevisionPreviews(suggestion.id, suggestion.revision));

          const addNodeActions = parsedResponse.patch.actions.filter(
            (action) => action.type === "ADD_NODE",
          );
          const addEdgeActions = parsedResponse.patch.actions.filter(
            (action) => action.type === "ADD_EDGE",
          );

          // F8b: catalog reads first so search_elements hits can gate ADD_NODE
          // in the same turn (no multi-turn model loop required).
          const { catalogToolResults: earlyCatalogResults } = runCatalogReadActions(
            parsedResponse.patch.actions,
          );
          catalogToolResults.push(...earlyCatalogResults);

          const previewNodeIds: string[] = [];
          const previewEdgeIds: string[] = [];

          const nameToIdMap = new Map<string, string>();
          const nodesMissingPosition: string[] = [];

          // Pass 1: Create root nodes (no parentId or null parentId)
          for (const action of addNodeActions) {
            const hasParentRef = action.payload.parentId?.startsWith("@ref:");
            if (hasParentRef) continue;

            const applied = applyDiagramPatchAction(action, nameToIdMap);
            if (applied.addedNodeId) {
              previewNodeIds.push(applied.addedNodeId);
              const name = action.payload.name?.trim();
              if (name) {
                nameToIdMap.set(name.toLowerCase(), applied.addedNodeId);
              }
              if (!action.payload.position) {
                nodesMissingPosition.push(applied.addedNodeId);
              }
            }
          }

          // Pass 2: Create child nodes (with parentId @ref)
          for (const action of addNodeActions) {
            const hasParentRef = action.payload.parentId?.startsWith("@ref:");
            if (!hasParentRef) continue;

            const applied = applyDiagramPatchAction(action, nameToIdMap);
            if (applied.addedNodeId) {
              previewNodeIds.push(applied.addedNodeId);
              const name = action.payload.name?.trim();
              if (name) {
                nameToIdMap.set(name.toLowerCase(), applied.addedNodeId);
              }
              if (!action.payload.position) {
                nodesMissingPosition.push(applied.addedNodeId);
              }
            }
          }

          for (const action of addEdgeActions) {
            const resolvedSourceId = resolveRef(action.payload.sourceId, nameToIdMap);
            const resolvedTargetId = resolveRef(action.payload.targetId, nameToIdMap);
            if (resolvedSourceId.startsWith("@ref:") || resolvedTargetId.startsWith("@ref:")) {
              console.warn(
                "[LLM] Unresolved @ref in ADD_EDGE - action skipped",
                action.payload.sourceId,
                action.payload.targetId,
              );
              continue;
            }
            const applied = applyDiagramPatchAction(
              {
                ...action,
                payload: {
                  ...action.payload,
                  sourceId: resolvedSourceId,
                  targetId: resolvedTargetId,
                },
              },
              nameToIdMap,
            );
            if (applied.addedEdgeId) {
              previewEdgeIds.push(applied.addedEdgeId);
            }
          }

          if (nodesMissingPosition.length > 0) {
            const diagramState = useDiagramStore.getState();
            const activeDiagramId = diagramState.activeDiagramId;
            const activeDiagram = activeDiagramId ? diagramState.diagrams[activeDiagramId] : null;
            const viewport = activeDiagram?.viewport ?? { x: 0, y: 0, zoom: 1 };
            const startX = 200 - viewport.x;
            const startY = 200 - viewport.y;
            const gridPositions = computeGridPositions(nodesMissingPosition.length, startX, startY);
            for (let index = 0; index < nodesMissingPosition.length; index += 1) {
              const nodeId = nodesMissingPosition[index];
              const pos = gridPositions[index];
              if (!nodeId || !pos) continue;
              diagramState.updateNodeLayout(nodeId, pos);
            }
          }

          nextPreviews.push({
            suggestionId: suggestion.id,
            nodeIds: previewNodeIds,
            edgeIds: previewEdgeIds,
          });
        }

        const locale = getResolvedAppLanguage();
        let assistantContent =
          parsedResponse.kind === "patch"
            ? buildPatchMessage(
                locale,
                // A revision counts its changes, not its one action.
                (parsedResponse.patch?.actions.length ?? 0) +
                  (taken.revision ? taken.revision.initial.length - 1 : 0),
              )
            : parsedResponse.kind === "text"
              ? parsedResponse.message
              : "";
        if (outlineErrors.length > 0) {
          const block = [
            "Journey outline not applied — errors:",
            ...outlineErrors.map((error) => `- ${error}`),
          ].join("\n");
          assistantContent = assistantContent ? `${assistantContent}\n\n${block}` : block;
        }
        if (catalogToolResults.length > 0) {
          const catalogBlock = [
            "Catalog tool results:",
            "```json",
            JSON.stringify(catalogToolResults, null, 2),
            "```",
          ].join("\n");
          assistantContent = assistantContent
            ? `${assistantContent}\n\n${catalogBlock}`
            : catalogBlock;
        }

        set({
          messages: get().messages.map((message) =>
            message.id === assistantMessageId
              ? {
                  ...message,
                  content: assistantContent,
                }
              : message,
          ),
          pendingSuggestions: nextSuggestions,
          pendingPreviews: nextPreviews,
          pendingAnalysis: null,
          streamingContent: null,
          isLoading: false,
          error: null,
        });
        persistThread();
      } catch (error) {
        const errorKind: LLMErrorKind = error instanceof LLMProviderError ? error.kind : "unknown";
        // An agent turn that failed after drawing keeps what it did: that is already on the canvas.
        const partial = get().messages.find((message) => message.id === assistantMessageId);
        set({
          messages: partial?.parts && partial.parts.length > 0 ? get().messages : outgoingMessages,
          streamingContent: null,
          isLoading: false,
          error: errorKind,
        });
        persistThread();
      }
    },

    addProposal: (preview, messageId = "") => registerProposal(preview, messageId),

    stopGeneration: () => {
      agentAbort?.abort();
    },

    acceptSuggestion: (suggestionId) => {
      const suggestion = get().pendingSuggestions.find(
        (candidateSuggestion) => candidateSuggestion.id === suggestionId,
      );
      if (!suggestion || suggestion.status !== "pending") {
        return;
      }

      const settle = (status: PendingSuggestion["status"]) =>
        settleSuggestion(suggestionId, status);

      // A plugin's reply (API 1.7) is already applied: keeping it only tells the plugin.
      const pluginHandlers = pluginSuggestionHandlers.get(suggestionId);
      if (pluginHandlers) {
        pluginSuggestionHandlers.delete(suggestionId);
        pluginHandlers.keep?.();
        settle("accepted");
        return;
      }

      ensureHistoryBoundary();

      const patchActions = suggestion.patch.actions;
      for (const action of patchActions) {
        if (action.type === "ADD_NODE" || action.type === "ADD_EDGE") {
          continue;
        }
        // A journey revision applies only the changes the reviewer kept, as one undo step.
        if (action.type === "REVISE_JOURNEY") {
          if (suggestion.revision) applyJourneyRevision(suggestion.revision);
          continue;
        }
        applyDiagramPatchAction(action);
      }

      set((state) => ({
        pendingSuggestions: state.pendingSuggestions.map((candidateSuggestion) =>
          candidateSuggestion.id === suggestionId
            ? { ...candidateSuggestion, status: "accepted" }
            : candidateSuggestion,
        ),
        pendingPreviews: state.pendingPreviews.filter(
          (pendingPreview) => pendingPreview.suggestionId !== suggestionId,
        ),
      }));
    },

    toggleRevisionGroup: (suggestionId, group) => {
      const suggestion = get().pendingSuggestions.find((s) => s.id === suggestionId);
      if (!suggestion?.revision || suggestion.status !== "pending") return;
      const unticked = suggestion.revision.unticked.includes(group)
        ? suggestion.revision.unticked.filter((g) => g !== group)
        : [...suggestion.revision.unticked, group];
      const revision = { ...suggestion.revision, unticked };
      set((state) => ({
        pendingSuggestions: state.pendingSuggestions.map((s) =>
          s.id === suggestionId ? { ...s, revision } : s,
        ),
        pendingPreviews: [
          ...state.pendingPreviews.filter((p) => p.suggestionId !== suggestionId),
          ...journeyRevisionPreviews(suggestionId, revision),
        ],
      }));
    },

    refreshRevisionPreview: (suggestionId) => {
      const suggestion = get().pendingSuggestions.find((s) => s.id === suggestionId);
      if (!suggestion?.revision || suggestion.status !== "pending") return;
      const revision = suggestion.revision;
      set((state) => ({
        pendingPreviews: [
          ...state.pendingPreviews.filter((p) => p.suggestionId !== suggestionId),
          ...journeyRevisionPreviews(suggestionId, revision),
        ],
      }));
    },

    rejectSuggestion: (suggestionId) => {
      const suggestion = get().pendingSuggestions.find(
        (candidateSuggestion) => candidateSuggestion.id === suggestionId,
      );
      if (!suggestion || suggestion.status !== "pending") {
        return;
      }

      // A plugin's reply is undone by the plugin (it restores its source; its sync removes the
      // elements). It may refuse — then the change stays, as if kept.
      const pluginHandlers = pluginSuggestionHandlers.get(suggestionId);
      if (pluginHandlers) {
        if (!pluginHandlers.discard) {
          get().acceptSuggestion(suggestionId);
          return;
        }
        pluginSuggestionHandlers.delete(suggestionId);
        const settle = (status: PendingSuggestion["status"]) =>
          settleSuggestion(suggestionId, status);
        void Promise.resolve()
          .then(() => pluginHandlers.discard?.())
          .then((refusal) => {
            if (typeof refusal === "string" && refusal) {
              toast.info(refusal);
              pluginHandlers.keep?.();
              settle("accepted");
            } else settle("rejected");
          })
          .catch((error: unknown) => {
            console.error("[llm] plugin discard failed:", error);
            settle("accepted");
          });
        return;
      }

      const preview = get().pendingPreviews.find(
        (pendingPreview) => pendingPreview.suggestionId === suggestionId,
      );

      if (preview && (preview.nodeIds.length > 0 || preview.edgeIds.length > 0)) {
        // Batched so a multi-node suggestion is removed as one undo step,
        // instead of pushing a history checkpoint per removed node/edge.
        useDiagramStore.getState().removeElements(preview.nodeIds, preview.edgeIds);
      }

      set((state) => ({
        pendingSuggestions: state.pendingSuggestions.map((candidateSuggestion) =>
          candidateSuggestion.id === suggestionId
            ? { ...candidateSuggestion, status: "rejected" }
            : candidateSuggestion,
        ),
        pendingPreviews: state.pendingPreviews.filter(
          (pendingPreview) => pendingPreview.suggestionId !== suggestionId,
        ),
      }));
    },

    clearHistory: () => {
      const { activeDiagramId } = get();
      if (activeDiagramId) {
        get().createThread(activeDiagramId);
      } else {
        set({
          messages: [],
          pendingSuggestions: [],
          pendingPreviews: [],
          pendingAnalysis: null,
          streamingContent: null,
          error: null,
          isLoading: false,
        });
      }
    },

    dismissPendingAnalysis: () => {
      set({ pendingAnalysis: null });
    },
  };
});

export function getPendingNodeIds(pendingPreviews: PendingNodePreview[]): Set<string> {
  return new Set(
    pendingPreviews
      .filter((pendingPreview) => pendingPreview.tone !== "remove")
      .flatMap((pendingPreview) => pendingPreview.nodeIds),
  );
}

/** The nodes a pending suggestion would remove (a journey revision's removals). */
export function getPendingRemovedNodeIds(pendingPreviews: PendingNodePreview[]): Set<string> {
  return new Set(
    pendingPreviews
      .filter((pendingPreview) => pendingPreview.tone === "remove")
      .flatMap((pendingPreview) => pendingPreview.nodeIds),
  );
}

export function getPendingEdgeIds(pendingPreviews: PendingNodePreview[]): Set<string> {
  return new Set(pendingPreviews.flatMap((pendingPreview) => pendingPreview.edgeIds));
}

export function getSuggestionIdForNode(
  pendingPreviews: PendingNodePreview[],
  nodeId: string,
): string | null {
  return (
    pendingPreviews.find((pendingPreview) => pendingPreview.nodeIds.includes(nodeId))
      ?.suggestionId ?? null
  );
}
