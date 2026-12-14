import type { LLMConfig, LLMPresetId, LLMProvider } from "../types";
import { getPreset } from "./presets";

/**
 * Capabilities are tri-state (ADR-0019): `true`, `false`, or `undefined` for unknown. Unknown is
 * never read as true, except for the first-party Anthropic and OpenAI presets, whose models the
 * curated table below describes.
 */
export interface ModelCapabilities {
  tools?: boolean;
  images?: boolean;
  contextTokens?: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringList = (value: unknown): string[] | undefined =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : undefined;

/** `tools` and `images` the table gives for a model-id prefix. First match wins. */
interface CuratedRow {
  prefix: string;
  tools: boolean;
  images: boolean;
}

const OFF = { tools: false, images: false } as const;
const ON = { tools: true, images: true } as const;

const ANTHROPIC_TABLE: readonly CuratedRow[] = [
  { prefix: "claude-instant", ...OFF },
  { prefix: "claude-2", ...OFF },
  { prefix: "claude-", ...ON },
];

const OPENAI_TABLE: readonly CuratedRow[] = [
  // Not chat models: nothing to call tools on.
  { prefix: "text-embedding", ...OFF },
  { prefix: "whisper", ...OFF },
  { prefix: "tts", ...OFF },
  { prefix: "dall-e", ...OFF },
  { prefix: "davinci", ...OFF },
  { prefix: "babbage", ...OFF },
  { prefix: "o1-mini", ...OFF },
  { prefix: "o1-preview", ...OFF },
  { prefix: "o3-mini", tools: true, images: false },
  { prefix: "o1", ...ON },
  { prefix: "o3", ...ON },
  { prefix: "o4", ...ON },
  { prefix: "gpt-5", ...ON },
  { prefix: "gpt-4.1", ...ON },
  { prefix: "gpt-4o", ...ON },
  { prefix: "gpt-4-turbo", ...ON },
  { prefix: "gpt-4", tools: true, images: false },
  { prefix: "gpt-3.5-turbo", tools: true, images: false },
];

function fromTable(table: readonly CuratedRow[], model: string): ModelCapabilities {
  const row = table.find((entry) => model.startsWith(entry.prefix));
  return row ? { tools: row.tools, images: row.images } : {};
}

/** The curated answer for a first-party model id, or nothing known. */
export function curatedCapabilities(provider: LLMProvider, model: string): ModelCapabilities {
  if (provider === "anthropic") return fromTable(ANTHROPIC_TABLE, model);
  if (provider === "openai") return fromTable(OPENAI_TABLE, model);
  return {};
}

/** OpenRouter: `supported_parameters` has "tools"; `architecture.input_modalities` has "image". */
function fromOpenRouter(raw: Record<string, unknown>): ModelCapabilities {
  const params = stringList(raw.supported_parameters);
  const architecture = isRecord(raw.architecture) ? raw.architecture : {};
  const modalities = stringList(architecture.input_modalities);
  return {
    ...(params ? { tools: params.includes("tools") } : {}),
    ...(modalities ? { images: modalities.includes("image") } : {}),
    ...(typeof raw.context_length === "number" ? { contextTokens: raw.context_length } : {}),
  };
}

/**
 * Ollama (`/api/show`: `capabilities: ["completion", "tools", "vision"]`) and LM Studio's
 * (`capabilities: ["tool_use"]`, `type: "vlm"`) say what a model does; a gateway usually says nothing.
 */
function fromReported(raw: Record<string, unknown>): ModelCapabilities {
  const reported = stringList(raw.capabilities);
  const vision = raw.type === "vlm";
  if (!reported && !vision) return {};
  return {
    ...(reported ? { tools: reported.includes("tools") || reported.includes("tool_use") } : {}),
    ...(reported || vision ? { images: vision || reported?.includes("vision") === true } : {}),
  };
}

/**
 * What one entry of an endpoint's model list says about the model. `undefined` fields are unknown.
 * `raw` is the entry as the service sent it; an entry that is not an object tells nothing.
 */
export function inferCapabilities(
  preset: LLMPresetId | undefined,
  provider: LLMProvider,
  raw: unknown,
): ModelCapabilities {
  const entry = isRecord(raw) ? raw : {};
  const id =
    typeof entry.id === "string" ? entry.id : typeof entry.name === "string" ? entry.name : "";
  if (provider === "anthropic" || provider === "openai") return curatedCapabilities(provider, id);
  if (preset === "openrouter") return fromOpenRouter(entry);
  return fromReported(entry);
}

export type CapabilitySource = "override" | "tested" | "inferred" | "first-party" | "unknown";

export interface ResolvedCapabilities {
  tools: boolean | undefined;
  images: boolean | undefined;
  /** Where `tools` came from, for the settings and for the "no tool call came back" message. */
  toolsSource: CapabilitySource;
}

type CapabilityInput = Pick<
  LLMConfig,
  "provider" | "preset" | "model" | "toolUse" | "imageInput" | "capabilities"
>;

const isFirstParty = (config: CapabilityInput): boolean =>
  getPreset(config.preset)?.firstParty === true ||
  (config.preset === undefined &&
    (config.provider === "openai" || config.provider === "anthropic"));

/**
 * The capabilities a connection runs with: the user's override, else what was recorded for this
 * model (read from the list or tested), else — for the first-party presets only — the curated
 * table, defaulting to true. Anything else stays unknown.
 */
export function resolveCapabilities(config: CapabilityInput): ResolvedCapabilities {
  const recorded =
    config.capabilities && config.capabilities.model === config.model
      ? config.capabilities
      : undefined;
  const firstParty = isFirstParty(config);
  const curated = firstParty ? curatedCapabilities(config.provider, config.model) : {};

  let tools: boolean | undefined;
  let toolsSource: CapabilitySource = "unknown";
  if (config.toolUse !== undefined) {
    tools = config.toolUse;
    toolsSource = "override";
  } else if (recorded?.tools !== undefined) {
    tools = recorded.tools;
    toolsSource = recorded.tested ? "tested" : "inferred";
  } else if (firstParty) {
    tools = curated.tools ?? true;
    toolsSource = "first-party";
  }

  const images =
    config.imageInput ?? recorded?.images ?? (firstParty ? (curated.images ?? true) : undefined);
  return { tools, images, toolsSource };
}

/** Why a connection is on the single-shot (envelope) path; null when it is an agent. */
export type LimitedReason = "proxy" | "unknown" | "false";

export function limitedReason(config: LLMConfig): LimitedReason | null {
  if (config.mode === "proxy") return "proxy";
  const { tools } = resolveCapabilities(config);
  if (tools === false) return "false";
  if (tools === true) {
    // A compatible endpoint is only called through its base URL.
    return config.provider === "custom" && !config.baseUrl ? "unknown" : null;
  }
  return "unknown";
}
