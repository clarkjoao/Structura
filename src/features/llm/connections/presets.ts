import type { LLMConnection, LLMPresetId, LLMProvider } from "../types";

/** The wire protocols the chat speaks (ADR-0019). `openai-responses` arrives with its adapter. */
export type ConnectionProtocol = "anthropic" | "openai-chat" | "openai-responses";

/**
 * A preset is data, not code (ADR-0019): it fills the fields a connection already has, so a
 * connection edited afterwards is just a connection. There is no code path per preset.
 */
export interface ConnectionPreset {
  id: LLMPresetId;
  /** i18n key of the name. */
  label: string;
  /** i18n key of the one-line description. */
  description: string;
  protocol: ConnectionProtocol;
  /** The connection `provider` this preset stores: the protocol family, as before presets. */
  provider: LLMProvider;
  /** Fixed, or the default the user may change; absent when the user must give one. */
  baseUrl?: string;
  /** Header that carries the key; Authorization (Bearer) when absent. */
  authHeader?: string;
  /** Path under the base URL (GET) that lists the models. */
  modelsPath?: string;
  /** Where to create a key. */
  keyUrl?: string;
  /** Runs on the user's machine: no key is required. */
  local?: boolean;
  /** Extra request headers the service asks for. */
  headers?: Record<string, string>;
  /** i18n key shown when the browser call fails with a network error (probable CORS). */
  corsHint?: string;
  /** The vendor's own service: tool use is assumed for its models until the table says otherwise. */
  firstParty?: boolean;
}

const k = (id: LLMPresetId, part: string) => `llmChat.settings.preset.${id}.${part}`;

export const CONNECTION_PRESETS: readonly ConnectionPreset[] = [
  {
    id: "openrouter",
    label: k("openrouter", "label"),
    description: k("openrouter", "description"),
    protocol: "openai-chat",
    provider: "custom",
    baseUrl: "https://openrouter.ai/api/v1",
    modelsPath: "/models",
    keyUrl: "https://openrouter.ai/keys",
    // Optional attribution OpenRouter shows for the app; its preflight allows it (measured). The
    // app's name only, never anything of the user's.
    headers: { "X-Title": "Structura" },
    corsHint: k("openrouter", "corsHint"),
  },
  {
    id: "openai",
    label: k("openai", "label"),
    description: k("openai", "description"),
    protocol: "openai-chat",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    modelsPath: "/models",
    keyUrl: "https://platform.openai.com/api-keys",
    corsHint: k("openai", "corsHint"),
    firstParty: true,
  },
  {
    id: "anthropic",
    label: k("anthropic", "label"),
    description: k("anthropic", "description"),
    protocol: "anthropic",
    provider: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    authHeader: "x-api-key",
    modelsPath: "/models",
    keyUrl: "https://console.anthropic.com/settings/keys",
    corsHint: k("anthropic", "corsHint"),
    firstParty: true,
  },
  {
    id: "ollama",
    label: k("ollama", "label"),
    description: k("ollama", "description"),
    protocol: "openai-chat",
    provider: "custom",
    baseUrl: "http://localhost:11434/v1",
    modelsPath: "/models",
    local: true,
    corsHint: k("ollama", "corsHint"),
  },
  {
    id: "lmstudio",
    label: k("lmstudio", "label"),
    description: k("lmstudio", "description"),
    protocol: "openai-chat",
    provider: "custom",
    baseUrl: "http://localhost:1234/v1",
    modelsPath: "/models",
    local: true,
    corsHint: k("lmstudio", "corsHint"),
  },
  {
    id: "openai-compatible",
    label: k("openai-compatible", "label"),
    description: k("openai-compatible", "description"),
    protocol: "openai-chat",
    provider: "custom",
    modelsPath: "/models",
    corsHint: k("openai-compatible", "corsHint"),
  },
];

export const PRESET_IDS: readonly LLMPresetId[] = CONNECTION_PRESETS.map((preset) => preset.id);

export function isPresetId(value: unknown): value is LLMPresetId {
  return typeof value === "string" && PRESET_IDS.some((id) => id === value);
}

export function getPreset(id: LLMPresetId | undefined): ConnectionPreset | undefined {
  return id === undefined ? undefined : CONNECTION_PRESETS.find((preset) => preset.id === id);
}

/** The protocol of a connection saved before presets: derived from its provider. */
export function protocolOf(
  connection: Pick<LLMConnection, "provider" | "preset">,
): ConnectionProtocol {
  const preset = getPreset(connection.preset);
  if (preset) return preset.protocol;
  return connection.provider === "anthropic" ? "anthropic" : "openai-chat";
}

/** The connection fields a preset fills; the user adds a key and a model. */
export function connectionFieldsFor(
  preset: ConnectionPreset,
): Pick<LLMConnection, "mode" | "provider" | "preset"> &
  Partial<Pick<LLMConnection, "baseUrl" | "authHeader">> {
  return {
    mode: "direct",
    provider: preset.provider,
    preset: preset.id,
    // The first-party providers have a fixed endpoint of their own; only a compatible one stores a URL.
    ...(preset.provider === "custom" && preset.baseUrl ? { baseUrl: preset.baseUrl } : {}),
  };
}
