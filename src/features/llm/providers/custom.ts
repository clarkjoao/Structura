import { chatCompletionsUrl, requestHeaders } from "../connections/endpoints";
import type { ChatMessage, LLMCompletion, LLMConfig } from "../types";
import { sendOpenAICompatibleMessage } from "./openai-compatible";

export async function sendMessage(
  config: LLMConfig,
  messages: ChatMessage[],
  systemPrompt: string,
  onChunk: (chunk: string) => void,
): Promise<LLMCompletion> {
  if (!config.baseUrl) {
    throw new Error("custom provider requires a baseUrl");
  }

  const headers = requestHeaders(config);

  const body = {
    model: config.model,
    stream: true,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((message) => ({ role: message.role, content: message.content })),
    ],
    ...(config.extraParams ?? {}),
  };

  return sendOpenAICompatibleMessage(
    {
      baseUrl: chatCompletionsUrl(config),
      headers,
      body,
      errorOrigin: "custom",
    },
    onChunk,
  );
}
