"use client";

import { useCallback, useMemo } from "react";
import type {
  AppendMessage,
  ExternalStoreAdapter,
  StartRunConfig,
  TextMessagePart,
  ToolCallMessagePart,
  ThreadAssistantMessage,
  ThreadMessage,
  ThreadSuggestion,
  ThreadUserMessage,
} from "@assistant-ui/core";
import { useLLMChat } from "@/features/canvas/chat";
import i18n from "@/infrastructure/i18n/i18n";
import type { ChatMessage, ChatPart } from "@/features/llm/types";
import type { LLMErrorKind } from "@/features/llm/errors";

function isJsonEnvelope(text: string): boolean {
  const trimmed = text.trimStart();
  return trimmed.startsWith("{") && trimmed.endsWith("}");
}

/**
 * An agent turn's part as a thread part (ADR-0018). A call still marked running in a message that
 * is not the one being generated was cut off: it says so, instead of spinning for ever.
 */
function partToThreadPart(part: ChatPart, live: boolean): TextMessagePart | ToolCallMessagePart {
  if (part.type === "text") return { type: "text", text: part.text };
  const interrupted = part.status === "running" && !live;
  const result = part.result
    ? part.result.text
    : interrupted
      ? i18n.t("llmChat.agent.interrupted")
      : undefined;
  const image = part.result?.image;
  const proposalId = part.result?.proposalId;
  return {
    type: "tool-call",
    toolCallId: part.id,
    toolName: part.name,
    args: part.args as ToolCallMessagePart["args"],
    argsText: JSON.stringify(part.args),
    ...(result !== undefined ? { result } : {}),
    ...(part.result?.isError || interrupted ? { isError: true } : {}),
    ...(image || proposalId ? { artifact: { image, proposalId } } : {}),
  };
}

/** `live`: the message being generated now (its steps are still arriving). */
export function chatMessageToThreadMessage(msg: ChatMessage, live = false): ThreadMessage {
  const textPart: TextMessagePart = { type: "text", text: msg.content };
  if (msg.role === "user") {
    const userMsg: ThreadUserMessage = {
      id: msg.id,
      role: "user",
      content: [textPart],
      attachments: [],
      createdAt: new Date(msg.timestamp),
      metadata: { custom: {} },
    };
    return userMsg;
  }
  const assistantMsg: ThreadAssistantMessage = {
    id: msg.id,
    role: "assistant",
    content:
      msg.parts && msg.parts.length > 0
        ? msg.parts.map((part) => partToThreadPart(part, live))
        : [textPart],
    status: live ? { type: "running" } : { type: "complete", reason: "stop" },
    createdAt: new Date(msg.timestamp),
    metadata: {
      unstable_state: null,
      unstable_annotations: [],
      unstable_data: [],
      steps: [],
      custom: msg.usage ? { usage: msg.usage } : {},
    },
  };
  return assistantMsg;
}

function extractTextFromAppendMessage(message: AppendMessage): string {
  const content = message.content;
  if (Array.isArray(content)) {
    return content
      .filter((part): part is TextMessagePart => part.type === "text")
      .map((part) => part.text)
      .join("");
  }
  if (typeof content === "string") return content;
  return "";
}

function mapErrorToMessage(kind: LLMErrorKind): string {
  const messages: Record<LLMErrorKind, string> = {
    auth: "Authentication failed. Please check your API key.",
    rate_limit: "Rate limit exceeded. Please wait and try again.",
    cors: "CORS error. Please check your server configuration.",
    network: "Network error. Please check your connection.",
    model: "Model not found. Please check your model settings.",
    server: "Server error. Please try again later.",
    timeout: "Request timed out. Please try again.",
    unknown: "An unexpected error occurred.",
  };
  return messages[kind] ?? messages.unknown;
}

export function useAssistantUIAdapter(): ExternalStoreAdapter<ThreadMessage> {
  const {
    send,
    stop,
    messages: chatMessages,
    isLoading,
    streamingContent,
    error: llmError,
    pendingSuggestions,
  } = useLLMChat({
    selectedNodeIds: new Set(),
    selectedNodeId: null,
  });

  const threadMessages = useMemo((): readonly ThreadMessage[] => {
    const lastAssistantIndex = [...chatMessages]
      .reverse()
      .findIndex((msg) => msg.role === "assistant");
    const actualAssistantIndex =
      lastAssistantIndex === -1 ? -1 : chatMessages.length - 1 - lastAssistantIndex;

    const lastAssistant =
      actualAssistantIndex === -1 ? undefined : chatMessages[actualAssistantIndex];
    // An agent turn shows its steps as they arrive: the message is built from its parts, not from
    // the streamed text the single-shot path replaces it with.
    const agentTurn = isLoading && (lastAssistant?.parts?.length ?? 0) > 0;
    const isActivelyStreaming =
      !agentTurn &&
      streamingContent !== null &&
      streamingContent.length > 0 &&
      actualAssistantIndex !== -1;

    const baseMessages = isActivelyStreaming
      ? chatMessages.slice(0, actualAssistantIndex)
      : chatMessages;

    const baseThreadMessages = baseMessages.map((message) =>
      chatMessageToThreadMessage(message, agentTurn && message.id === lastAssistant?.id),
    );

    if (!isActivelyStreaming || actualAssistantIndex === -1) {
      return baseThreadMessages;
    }

    const lastMsg = chatMessages[actualAssistantIndex];

    if (isJsonEnvelope(streamingContent)) {
      const emptyTextPart: TextMessagePart = { type: "text", text: "" };
      const streamingAssistant: ThreadAssistantMessage = {
        id: lastMsg.id,
        role: "assistant",
        content: [emptyTextPart],
        status: { type: "running" },
        createdAt: new Date(lastMsg.timestamp),
        metadata: {
          unstable_state: null,
          unstable_annotations: [],
          unstable_data: [],
          steps: [],
          custom: {},
        },
      };
      return [...baseThreadMessages, streamingAssistant];
    }

    const textPart: TextMessagePart = {
      type: "text",
      text: streamingContent,
      status: { type: "running" },
    };
    const streamingAssistant: ThreadAssistantMessage = {
      id: lastMsg.id,
      role: "assistant",
      content: [textPart],
      status: { type: "running" },
      createdAt: new Date(lastMsg.timestamp),
      metadata: {
        unstable_state: null,
        unstable_annotations: [],
        unstable_data: [],
        steps: [],
        custom: {},
      },
    };
    return [...baseThreadMessages, streamingAssistant];
  }, [chatMessages, streamingContent, isLoading]);

  const suggestions = useMemo((): readonly ThreadSuggestion[] => {
    return pendingSuggestions
      .filter((s) => s.status === "pending")
      .map((s): ThreadSuggestion => ({
        title: s.patch.description || "Suggested change",
        prompt: `Accept suggestion ${s.id}`,
      }));
  }, [pendingSuggestions]);

  const errorMessage = useMemo((): string | null => {
    if (!llmError) return null;
    return mapErrorToMessage(llmError);
  }, [llmError]);

  const onNew = useCallback(
    async (message: AppendMessage): Promise<void> => {
      const text = extractTextFromAppendMessage(message);
      if (!text.trim()) return;
      await send(text, []);
    },
    [send],
  );

  const onCancel = useCallback(async (): Promise<void> => {
    stop();
  }, [stop]);

  const onEdit = useCallback(
    async (message: AppendMessage): Promise<void> => {
      await onNew(message);
    },
    [onNew],
  );

  const onReload = useCallback(
    async (_parentId: string | null, _config: StartRunConfig): Promise<void> => {
      const lastUserMessage = [...chatMessages].reverse().find((msg) => msg.role === "user");
      if (lastUserMessage) {
        await send(lastUserMessage.content, []);
      }
    },
    [chatMessages, send],
  );

  const setMessages = useCallback((_messages: readonly ThreadMessage[]) => {
    // The Structura store owns thread/messages lifecycle.
  }, []);

  return useMemo<ExternalStoreAdapter<ThreadMessage>>(
    () => ({
      messages: threadMessages,
      suggestions,
      isLoading,
      isRunning: isLoading && streamingContent !== null,
      error: errorMessage,
      onNew,
      onCancel,
      onEdit,
      onReload,
      setMessages,
      isSendDisabled: false,
      isDisabled: false,
    }),
    [
      threadMessages,
      suggestions,
      isLoading,
      streamingContent,
      errorMessage,
      onNew,
      onCancel,
      onEdit,
      onReload,
      setMessages,
    ],
  );
}
