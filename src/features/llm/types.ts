import type { KindTextBase, KindTextChange } from "@/features/diagram-kinds/kind.types";
import type { ComponentPatch, ComponentType, Connection, EdgeStyle } from "@/features/diagram";

export type LLMProvider = "openai" | "anthropic" | "custom";
export type LLMMode = "direct" | "proxy";

/** The connection presets (ADR-0019); their data lives in `connections/presets.ts`. */
export type LLMPresetId =
  "openrouter" | "openai" | "anthropic" | "ollama" | "lmstudio" | "openai-compatible";

/**
 * What a model is known to do, recorded for one model id. A missing field is unknown, not false:
 * only an endpoint's own report, a curated table or a passed Test connection set one.
 */
export interface RecordedCapabilities {
  /** The model these were read for; they do not carry over to another model. */
  model: string;
  tools?: boolean;
  images?: boolean;
  /** Set when Test connection made a real call, so the result is not just inferred. */
  tested?: boolean;
}

export interface LLMConfig {
  mode: LLMMode;
  provider: LLMProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
  authHeader?: string;
  extraHeaders?: Record<string, string>;
  extraParams?: Record<string, unknown>;
  preset?: LLMPresetId;
  /** Override: the model takes tool calls (true) or does not (false); unset follows what is known. */
  toolUse?: boolean;
  /** Override: the model reads images, so the agent may send screenshots. */
  imageInput?: boolean;
  capabilities?: RecordedCapabilities;
}

export interface LLMConnection {
  id: string;
  name: string;
  mode: LLMMode;
  provider: LLMProvider;
  baseUrl?: string;
  authHeader?: string;
  apiKey: string;
  model: string;
  extraHeaders?: Record<string, string>;
  extraParams?: Record<string, unknown>;
  preset?: LLMPresetId;
  toolUse?: boolean;
  imageInput?: boolean;
  capabilities?: RecordedCapabilities;
}

/**
 * Why the model stopped emitting.
 *
 * `length` means the provider cut the response at its output-token ceiling, so
 * whatever arrived is incomplete by construction. The generation pipeline has to
 * be able to tell that apart from a natural stop: both reach the parser as text
 * that fails to parse, and reporting "not valid JSON" for a cut-off diagram
 * sends the user looking for a modelling problem that is not there.
 */
export type LLMStopReason = "stop" | "length" | "unknown";

/** A finished model response plus the reason the provider stopped it. */
export interface LLMCompletion {
  text: string;
  stopReason: LLMStopReason;
}

/** What a tool answered, as a thread keeps it: its text, and a thumbnail of an image it returned. */
export interface ChatToolResult {
  isError?: boolean;
  text: string;
  image?: { mediaType: string; data: string };
  /** The proposal (a pending suggestion) a render left, to offer Keep / Discard in the chat. */
  proposalId?: string;
}

/**
 * One piece of an agent turn (ADR-0018), in order. `step` is the model call it belongs to: a
 * step's text and tool calls are one assistant message, their results the user message after it.
 */
export type ChatPart =
  | { type: "text"; step: number; text: string }
  | {
      type: "tool-call";
      step: number;
      id: string;
      name: string;
      args: Record<string, unknown>;
      status: "running" | "done" | "error";
      result?: ChatToolResult;
    };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  /** An agent turn's steps and tool calls; absent on a message of the single-shot path. */
  parts?: ChatPart[];
  /** Tokens the turn used, summed over its steps. */
  usage?: { inputTokens: number; outputTokens: number };
}

export interface ConversationThread {
  id: string;
  diagramId: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface DiagramThreadState {
  threads: ConversationThread[];
  activeThreadId: string;
}

export type DiagramPatchAction =
  | {
      type: "ADD_NODE";
      payload: {
        nodeType: ComponentType;
        name: string;
        parentId: string | null;
        position?: { x: number; y: number };
        awsService?: string;
      };
    }
  | { type: "REMOVE_NODE"; payload: { nodeId: string } }
  | { type: "UPDATE_NODE"; payload: { nodeId: string; patch: ComponentPatch } }
  | {
      type: "ADD_EDGE";
      payload: {
        sourceId: string;
        targetId: string;
        label: string;
        edgeStyle?: EdgeStyle;
        patch?: Partial<Omit<Connection, "id" | "sourceId" | "targetId" | "label">>;
      };
    }
  | { type: "REMOVE_EDGE"; payload: { edgeId: string } }
  | { type: "INSERT_PATTERN"; payload: { patternId: string; provider?: string } }
  | { type: "AUTO_LAYOUT"; payload: Record<string, never> }
  | { type: "ADD_JOURNEY_OUTLINE"; payload: { outline: string; afterStepId?: string } }
  | { type: "REVISE_JOURNEY"; payload: { outline: string } }
  | { type: "GET_TAGS"; payload: Record<string, never> }
  | { type: "LIST_ELEMENT_FAMILIES"; payload: Record<string, never> }
  | { type: "LIST_PATTERNS"; payload: Record<string, never> }
  | {
      type: "SEARCH_ELEMENTS";
      payload: {
        query: string;
        familyId?: string;
        categoryId?: string;
        limit?: number;
      };
    };

export interface DiagramPatch {
  id: string;
  description: string;
  actions: DiagramPatchAction[];
  toolCalls?: LLMToolCall[];
}

export interface PendingSuggestion {
  id: string;
  messageId: string;
  patch: DiagramPatch;
  status: "pending" | "accepted" | "rejected";
  /** A revision of the guided journey, reviewed change by change (spec guided-assistant-revisions). */
  revision?: JourneyRevision;
}

/** What a journey revision was read against, and what the reviewer has left out. */
export interface JourneyRevision {
  /** The journey as the assistant saw it, with its handles. */
  base: KindTextBase;
  /** The revised journey the assistant sent. */
  outline: string;
  /** The changes when it arrived: a change gone since is shown as no longer applicable. */
  initial: ReadonlyArray<
    Pick<KindTextChange, "key" | "kind" | "label" | "values" | "group" | "phase" | "reason">
  >;
  /** Dependency groups the reviewer unticked. */
  unticked: readonly string[];
}

export interface PendingNodePreview {
  suggestionId: string;
  nodeIds: string[];
  edgeIds: string[];
  /** How the nodes are marked: a change (default) or a removal. */
  tone?: "change" | "remove";
  /** Whether each node gets the Keep / Discard toolbar (not for a reviewed revision). */
  toolbars?: boolean;
  /** Fit the canvas to these nodes when the preview arrives (plugin chat replies). */
  focus?: boolean;
  /** Whether Discard is offered (false when the plugin cannot undo the change). */
  discardable?: boolean;
}

export type AnalysisSeverity = "critical" | "high" | "medium" | "low" | "info";

export interface AnalysisFinding {
  severity: AnalysisSeverity;
  category: string;
  title: string;
  detail: string;
  recommendation: string;
  affectedNodes?: string[];
}

export interface AnalysisResponse {
  mode: "analysis";
  summary: string;
  findings: AnalysisFinding[];
  strengths: string[];
  nextSteps: string[];
}

export type ParsedLLMResponse =
  | { kind: "text"; message: string }
  | { kind: "patch"; message: string; patch: DiagramPatch | null }
  | { kind: "analysis"; analysis: AnalysisResponse };

export interface MentionItem {
  id: string;
  kind: "node" | "edge";
  label: string;
  subLabel: string;
  serialized: string;
}

export interface ActiveMention {
  mentionId: string;
  label: string;
}

export interface LLMTool {
  name: string;
  description: string;
  parametersSchema: Record<string, unknown>;
}

export interface LLMToolCall {
  tool: string;
  parameters: Record<string, unknown>;
}
