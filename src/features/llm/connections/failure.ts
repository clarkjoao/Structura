import type { LLMPresetId } from "../types";
import { getPreset } from "./presets";

/**
 * How a call to a connection can fail (ADR-0019). A browser reports a blocked cross-origin call,
 * a refused connection and an offline machine alike, as `TypeError: Failed to fetch`: that is
 * reported as probable CORS (`cors`), and the hint names the setting to change for the preset.
 */
export type ConnectionFailureKind = "cors" | "auth" | "network" | "http";

export interface ConnectionFailure {
  kind: ConnectionFailureKind;
  /** i18n key of what to change. */
  hint: string;
  status?: number;
  /** A short, redacted line from the server, when it sent one. */
  detail?: string;
}

const MAX_DETAIL = 200;

/** Removes the key from text that may echo it. Never returns, logs or stores the key itself. */
export function redact(text: string, secret: string): string {
  const clean = secret.trim();
  const body = clean.length >= 4 ? text.split(clean).join("***") : text;
  return body.replace(/\s+/g, " ").trim().slice(0, MAX_DETAIL);
}

const isTypeError = (error: unknown): boolean => error instanceof TypeError;
const isAbort = (error: unknown): boolean => error instanceof Error && error.name === "AbortError";

export function failureFromThrown(
  error: unknown,
  preset: LLMPresetId | undefined,
  secret: string,
): ConnectionFailure {
  if (isTypeError(error)) {
    return {
      kind: "cors",
      hint: getPreset(preset)?.corsHint ?? "llmChat.connection.hint.cors",
    };
  }
  if (isAbort(error)) return { kind: "network", hint: "llmChat.connection.hint.timeout" };
  return {
    kind: "network",
    hint: "llmChat.connection.hint.network",
    ...(error instanceof Error && error.message ? { detail: redact(error.message, secret) } : {}),
  };
}

export async function failureFromResponse(
  response: Response,
  secret: string,
): Promise<ConnectionFailure> {
  let body = "";
  try {
    body = await response.text();
  } catch {
    // The status alone says enough.
  }
  const detail = redact(body, secret);
  const status = response.status;
  if (status === 401 || status === 403) {
    return {
      kind: "auth",
      hint: "llmChat.connection.hint.auth",
      status,
      ...(detail ? { detail } : {}),
    };
  }
  return {
    kind: "http",
    hint: status === 404 ? "llmChat.connection.hint.notFound" : "llmChat.connection.hint.http",
    status,
    ...(detail ? { detail } : {}),
  };
}
