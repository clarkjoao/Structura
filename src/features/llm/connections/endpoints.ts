import type { LLMConfig } from "../types";
import { getPreset } from "./presets";

/** What the URLs and headers of a connection depend on; never logged, never put in a result. */
export type EndpointSource = Pick<
  LLMConfig,
  "provider" | "preset" | "baseUrl" | "authHeader" | "extraHeaders" | "apiKey"
>;

const OPENAI_BASE = "https://api.openai.com/v1";
const ANTHROPIC_BASE = "https://api.anthropic.com/v1";
const CHAT_SUFFIX = "/chat/completions";

const trimSlash = (url: string) => url.replace(/\/+$/, "");

/** An API root such as `https://host/v1` or `https://host/api/v2`: a path no one posts chats to. */
const API_ROOT = /\/v\d+$/;

/**
 * The endpoint a chat.completions call goes to. A connection saved before presets stores the full
 * endpoint as its base URL, and keeps it; a preset's base is the API root, and the path is added.
 * A connection with no preset whose URL is an API root (`…/v1`, what the form asks for) is the
 * same: posting to the root itself answers 404 while the model list, under the root, works.
 */
export function chatCompletionsUrl(source: EndpointSource): string {
  if (source.provider === "openai") return `${OPENAI_BASE}${CHAT_SUFFIX}`;
  const base = trimSlash(source.baseUrl ?? "");
  if (base.endsWith(CHAT_SUFFIX)) return base;
  if (!source.preset && !API_ROOT.test(base)) return base;
  return `${base}${CHAT_SUFFIX}`;
}

/** The URL that lists the models, or null when the endpoint cannot be known. */
export function modelsUrl(source: EndpointSource): string | null {
  if (source.provider === "openai") return `${OPENAI_BASE}/models`;
  if (source.provider === "anthropic") return `${ANTHROPIC_BASE}/models`;
  const base = trimSlash(source.baseUrl ?? "");
  if (base === "") return null;
  if (base.endsWith(CHAT_SUFFIX)) return `${base.slice(0, -CHAT_SUFFIX.length)}/models`;
  return `${base}${getPreset(source.preset)?.modelsPath ?? "/models"}`;
}

/** The URL of a one-message completion with the chosen model. */
export function completionUrl(source: EndpointSource): string | null {
  if (source.provider === "anthropic") return `${ANTHROPIC_BASE}/messages`;
  const url = chatCompletionsUrl(source);
  return url === "" ? null : url;
}

/** Request headers: the key (when there is one), the preset's own and the user's extra ones. */
export function requestHeaders(source: EndpointSource): Record<string, string> {
  const extra = source.extraHeaders ?? {};
  if (source.provider === "anthropic") {
    return {
      "x-api-key": source.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
      ...extra,
    };
  }
  const name = source.authHeader?.trim() || "Authorization";
  const value = name.toLowerCase() === "authorization" ? `Bearer ${source.apiKey}` : source.apiKey;
  return {
    // A local server needs no key: an empty "Bearer " is worse than none.
    ...(source.apiKey === "" ? {} : { [name]: value }),
    ...(getPreset(source.preset)?.headers ?? {}),
    ...extra,
  };
}
