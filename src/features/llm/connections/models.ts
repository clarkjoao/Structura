import { kvGetItem, kvSetItem } from "@/infrastructure/persistence/kvStorage";
import type { LLMPresetId } from "../types";
import { inferCapabilities, type ModelCapabilities } from "./capabilities";
import { modelsUrl, requestHeaders, type EndpointSource } from "./endpoints";
import { failureFromResponse, failureFromThrown, type ConnectionFailure } from "./failure";

/** One model an endpoint lists, with what the list says it can do (unknown fields are absent). */
export interface ModelInfo {
  id: string;
  label?: string;
  capabilities: ModelCapabilities;
}

export type ModelListResult =
  { ok: true; models: ModelInfo[]; fromCache: boolean } | { ok: false; error: ConnectionFailure };

export const MODEL_LIST_TTL_MS = 10 * 60 * 1000;
const CACHE_PREFIX = "structura:llm:models:";

interface CachedList {
  at: number;
  models: ModelInfo[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The cache key names the endpoint, never the key: a list is cached per preset and base URL in
 * `kvStorage`, and not in the connection record.
 */
export function modelCacheKey(source: Pick<EndpointSource, "provider" | "preset" | "baseUrl">) {
  return `${CACHE_PREFIX}${source.preset ?? source.provider}:${source.baseUrl ?? ""}`;
}

function cachedCapabilities(raw: unknown): ModelCapabilities {
  if (!isRecord(raw)) return {};
  return {
    ...(typeof raw.tools === "boolean" ? { tools: raw.tools } : {}),
    ...(typeof raw.images === "boolean" ? { images: raw.images } : {}),
    ...(typeof raw.contextTokens === "number" ? { contextTokens: raw.contextTokens } : {}),
  };
}

function readCache(key: string, now: number): ModelInfo[] | null {
  try {
    const raw = kvGetItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || typeof parsed.at !== "number" || !Array.isArray(parsed.models)) {
      return null;
    }
    if (now - parsed.at > MODEL_LIST_TTL_MS) return null;
    return parsed.models.flatMap((entry): ModelInfo[] => {
      if (!isRecord(entry) || typeof entry.id !== "string") return [];
      return [
        {
          id: entry.id,
          ...(typeof entry.label === "string" ? { label: entry.label } : {}),
          capabilities: cachedCapabilities(entry.capabilities),
        },
      ];
    });
  } catch {
    return null;
  }
}

function writeCache(key: string, models: ModelInfo[], now: number): void {
  const value: CachedList = { at: now, models };
  kvSetItem(key, JSON.stringify(value));
}

/** The entries of a list response: OpenAI-style `data`, or `models` (Ollama's native shape). */
function entriesOf(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (!isRecord(body)) return [];
  if (Array.isArray(body.data)) return body.data;
  if (Array.isArray(body.models)) return body.models;
  return [];
}

/** Reads a model list response of any of the supported shapes. Exported for tests. */
export function parseModelList(
  body: unknown,
  preset: LLMPresetId | undefined,
  source: Pick<EndpointSource, "provider">,
): ModelInfo[] {
  const seen = new Set<string>();
  const out: ModelInfo[] = [];
  for (const entry of entriesOf(body)) {
    if (!isRecord(entry)) continue;
    const id =
      typeof entry.id === "string" ? entry.id : typeof entry.name === "string" ? entry.name : "";
    if (id === "" || seen.has(id)) continue;
    seen.add(id);
    const label =
      typeof entry.display_name === "string"
        ? entry.display_name
        : typeof entry.name === "string" && entry.name !== id
          ? entry.name
          : undefined;
    out.push({
      id,
      ...(label ? { label } : {}),
      capabilities: inferCapabilities(preset, source.provider, entry),
    });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export interface ListModelsOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Skip the cache and fetch (Test connection, a refresh button). */
  force?: boolean;
  signal?: AbortSignal;
}

/**
 * The models an endpoint lists, with capabilities inferred (ADR-0019). Optional by design: every
 * failure is a typed result, never a throw, and saving a connection never waits on it. The key is
 * sent as the endpoint wants it and appears in no result.
 */
export async function listModels(
  source: EndpointSource,
  options: ListModelsOptions = {},
): Promise<ModelListResult> {
  const now = (options.now ?? Date.now)();
  const key = modelCacheKey(source);
  if (!options.force) {
    const cached = readCache(key, now);
    if (cached) return { ok: true, models: cached, fromCache: true };
  }
  const url = modelsUrl(source);
  if (!url) {
    return { ok: false, error: { kind: "http", hint: "llmChat.connection.hint.noBaseUrl" } };
  }
  const doFetch = options.fetchImpl ?? ((...args) => fetch(...args));
  let response: Response;
  try {
    response = await doFetch(url, {
      method: "GET",
      headers: requestHeaders(source),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    return { ok: false, error: failureFromThrown(error, source.preset, source.apiKey) };
  }
  if (!response.ok) {
    return { ok: false, error: await failureFromResponse(response, source.apiKey) };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: { kind: "http", hint: "llmChat.connection.hint.badList" } };
  }
  const models = parseModelList(body, source.preset, source);
  // A list that parsed to nothing is not worth caching: the next open asks again.
  if (models.length > 0) writeCache(key, models, now);
  return { ok: true, models, fromCache: false };
}

/**
 * Ollama's list does not carry capabilities; `/api/show` does, per model. Best effort: unknown
 * when the call fails, so the picker stays usable.
 */
export async function ollamaModelCapabilities(
  baseUrl: string,
  model: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<ModelCapabilities> {
  try {
    const origin = new URL(baseUrl).origin;
    const response = await fetchImpl(`${origin}/api/show`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
    });
    if (!response.ok) return {};
    const body: unknown = await response.json();
    return inferCapabilities("ollama", "custom", body);
  } catch {
    return {};
  }
}
