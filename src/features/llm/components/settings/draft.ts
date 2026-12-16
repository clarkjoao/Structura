import { getPresetsForProvider } from "../../model-presets";
import { getPreset, connectionFieldsFor } from "../../connections/presets";
import type { EndpointSource } from "../../connections/endpoints";
import type {
  LLMConnection,
  LLMMode,
  LLMPresetId,
  LLMProvider,
  RecordedCapabilities,
} from "../../types";

/** An override as the form shows it: follow what is known, or say yes or no. */
export type OverrideChoice = "auto" | "yes" | "no";

/** What the preset picker offers: a preset, or the team proxy (a mode, not a preset). */
export type ConnectionChoice = LLMPresetId | "proxy";

export interface DraftState {
  id?: string;
  name: string;
  choice: ConnectionChoice;
  /** The preset as stored: absent on a connection saved before presets, which stays as it was. */
  preset?: LLMPresetId;
  mode: LLMMode;
  provider: LLMProvider;
  baseUrl: string;
  authHeader: string;
  apiKey: string;
  model: string;
  extraHeadersText: string;
  extraBodyParamsText: string;
  toolUse: OverrideChoice;
  imageInput: OverrideChoice;
  capabilities?: RecordedCapabilities;
}

export interface DraftErrors {
  baseUrl?: "required" | "invalid";
  extraHeaders?: "invalid";
  extraBodyParams?: "invalid";
}

const URL_PATTERN = /^https?:\/\/\S+$/i;

export function emptyDraft(choice: ConnectionChoice = "openrouter"): DraftState {
  const base: DraftState = {
    name: "",
    choice,
    mode: "direct",
    provider: "openai",
    baseUrl: "",
    authHeader: "",
    apiKey: "",
    model: "",
    extraHeadersText: "",
    extraBodyParamsText: "",
    toolUse: "auto",
    imageInput: "auto",
  };
  return applyChoice(base, choice);
}

/** Picks a preset (or the proxy) in a draft: fills what the preset fills, keeps name and key. */
export function applyChoice(draft: DraftState, choice: ConnectionChoice): DraftState {
  if (choice === "proxy") {
    return {
      ...draft,
      choice,
      preset: undefined,
      mode: "proxy",
      provider: "openai",
      baseUrl: "",
      model: "",
      capabilities: undefined,
    };
  }
  const preset = getPreset(choice);
  if (!preset) return draft;
  const fields = connectionFieldsFor(preset);
  return {
    ...draft,
    choice,
    mode: "direct",
    provider: fields.provider,
    preset: fields.preset,
    baseUrl: fields.baseUrl ?? "",
    authHeader: "",
    model: "",
    capabilities: undefined,
  };
}

const overrideOf = (value: boolean | undefined): OverrideChoice =>
  value === undefined ? "auto" : value ? "yes" : "no";
const overrideValue = (choice: OverrideChoice): boolean | undefined =>
  choice === "auto" ? undefined : choice === "yes";

export function choiceFor(connection: LLMConnection): ConnectionChoice {
  if (connection.mode === "proxy") return "proxy";
  if (connection.preset) return connection.preset;
  if (connection.provider === "anthropic") return "anthropic";
  if (connection.provider === "openai") return "openai";
  return "openai-compatible";
}

export function draftFromConnection(connection: LLMConnection): DraftState {
  return {
    id: connection.id,
    name: connection.name,
    choice: choiceFor(connection),
    preset: connection.preset,
    mode: connection.mode,
    provider: connection.provider,
    baseUrl: connection.baseUrl ?? "",
    authHeader: connection.authHeader ?? "",
    apiKey: connection.apiKey,
    model: connection.model,
    extraHeadersText: connection.extraHeaders
      ? JSON.stringify(connection.extraHeaders, null, 2)
      : "",
    extraBodyParamsText: connection.extraParams
      ? JSON.stringify(connection.extraParams, null, 2)
      : "",
    toolUse: overrideOf(connection.toolUse),
    imageInput: overrideOf(connection.imageInput),
    capabilities: connection.capabilities,
  };
}

function parseJson(text: string): { value: unknown } | { error: true } {
  if (text.trim() === "") return { value: undefined };
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { error: true };
  }
}

const isStringRecord = (value: unknown): value is Record<string, string> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((entry) => typeof entry === "string");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether a base URL is asked of the user at all: only a compatible endpoint has one. */
export const usesBaseUrl = (draft: Pick<DraftState, "mode" | "provider">): boolean =>
  draft.mode === "direct" && draft.provider === "custom";

export function validateDraft(draft: DraftState): DraftErrors {
  const errors: DraftErrors = {};
  if (usesBaseUrl(draft)) {
    const url = draft.baseUrl.trim();
    if (url === "") errors.baseUrl = "required";
    else if (!URL_PATTERN.test(url)) errors.baseUrl = "invalid";
  }
  const headers = parseJson(draft.extraHeadersText);
  if ("error" in headers || (headers.value !== undefined && !isStringRecord(headers.value))) {
    errors.extraHeaders = "invalid";
  }
  const params = parseJson(draft.extraBodyParamsText);
  if ("error" in params || (params.value !== undefined && !isRecord(params.value))) {
    errors.extraBodyParams = "invalid";
  }
  return errors;
}

/** Whether the form may be saved. A key is never required: a failed check must not block saving. */
export function canSave(draft: DraftState): boolean {
  if (draft.mode === "proxy") return true;
  if (draft.model.trim() === "") return false;
  return !usesBaseUrl(draft) || draft.baseUrl.trim() !== "";
}

export function connectionFromDraft(
  draft: DraftState,
  defaultName: string,
): Omit<LLMConnection, "id"> & { id?: string } {
  const name = draft.name.trim() || defaultName;
  if (draft.mode === "proxy") {
    return {
      id: draft.id,
      name,
      mode: "proxy",
      provider: draft.provider === "custom" ? "openai" : draft.provider,
      apiKey: draft.apiKey,
      model: draft.model.trim() || "gpt-4o-mini",
      baseUrl: undefined,
      authHeader: undefined,
      preset: undefined,
      toolUse: undefined,
      imageInput: undefined,
      capabilities: undefined,
    };
  }
  const model = draft.model.trim();
  const headers = parseJson(draft.extraHeadersText);
  const params = parseJson(draft.extraBodyParamsText);
  const custom = draft.provider === "custom";
  return {
    id: draft.id,
    name,
    mode: "direct",
    provider: draft.provider,
    preset: draft.preset,
    apiKey: draft.apiKey,
    model,
    baseUrl: custom ? draft.baseUrl.trim() : undefined,
    authHeader: custom ? draft.authHeader.trim() || undefined : undefined,
    extraHeaders:
      custom && !("error" in headers) && isStringRecord(headers.value) ? headers.value : undefined,
    extraParams: !("error" in params) && isRecord(params.value) ? params.value : undefined,
    toolUse: overrideValue(draft.toolUse),
    imageInput: overrideValue(draft.imageInput),
    // What was read for another model does not carry over to this one.
    capabilities: draft.capabilities?.model === model ? draft.capabilities : undefined,
  };
}

/** What the model list and Test connection need from a draft, with the preset's defaults filled. */
export function endpointOf(draft: DraftState): EndpointSource {
  const headers = parseJson(draft.extraHeadersText);
  return {
    provider: draft.provider,
    preset: draft.preset,
    apiKey: draft.apiKey,
    ...(usesBaseUrl(draft) && draft.baseUrl.trim() ? { baseUrl: draft.baseUrl.trim() } : {}),
    ...(draft.authHeader.trim() ? { authHeader: draft.authHeader.trim() } : {}),
    ...(!("error" in headers) && isStringRecord(headers.value)
      ? { extraHeaders: headers.value }
      : {}),
  };
}

/** The bundled models for a first-party provider: the picker's offline fallback. */
export function fallbackModels(provider: LLMProvider): Array<{ id: string; label: string }> {
  return getPresetsForProvider(provider).map((preset) => ({
    id: preset.model,
    label: preset.label,
  }));
}

/** The i18n key of a base URL problem. */
export const baseUrlMessageKey = (error: NonNullable<DraftErrors["baseUrl"]>): string =>
  error === "required"
    ? "llmChat.settings.customProvider.baseUrlRequired"
    : "llmChat.settings.customProvider.baseUrlInvalid";

/**
 * The name a connection gets when the user types none: where it goes and with which model
 * ("OpenRouter · gpt-4o"), so the list of connections reads without anyone naming them.
 */
export function defaultConnectionName(draft: DraftState, text: (key: string) => string): string {
  const provider = text(
    draft.choice === "proxy"
      ? "llmChat.settings.preset.proxy.label"
      : (getPreset(draft.choice)?.label ?? `llmChat.settings.preset.${draft.choice}.label`),
  );
  const model = draft.model.trim();
  return model === "" ? provider : `${provider} · ${model}`;
}
