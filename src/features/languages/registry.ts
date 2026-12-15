import type { LanguageContribution } from "./language.types";

/**
 * The language registry (ADR-0015).
 *
 * A leaf module: no store, no canvas, no plugin runtime — the plugin API, the menus and the
 * language service can all read it without an import cycle. Built-in languages register from
 * `./bootstrap`, plugin languages through `api.registerLanguage`. Read it at use time, never in
 * a module-level initialiser.
 */

const SEGMENT = "[a-z0-9]+(?:-[a-z0-9]+)*";
const BUILT_IN_ID = new RegExp(`^${SEGMENT}$`);
const CONTRIBUTED_ID = new RegExp(`^${SEGMENT}:${SEGMENT}$`);

interface Entry {
  contribution: LanguageContribution;
  builtIn: boolean;
}

const builtIns = new Map<string, Entry>();
const contributed = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: readonly Entry[] = [];

function fail(id: string, reason: string): never {
  throw new Error(`[languages] Cannot register "${id}": ${reason}`);
}

function notifyChanged(): void {
  // Built-ins first, then plugins in registration order: the order `detectLanguage` tries.
  snapshot = [...builtIns.values(), ...contributed.values()];
  for (const listener of listeners) listener();
}

export function isBuiltInLanguageId(id: unknown): id is string {
  return typeof id === "string" && BUILT_IN_ID.test(id);
}

export function isContributedLanguageId(id: unknown): id is string {
  return typeof id === "string" && CONTRIBUTED_ID.test(id);
}

/**
 * Validates and registers a language. Throws, and leaves the registry unchanged, on a malformed
 * id, a duplicate, no extension, or a missing `detect`, `validate` or `guide`.
 *
 * `contributed` marks a plugin's language: its id must be `<pluginId>:<kebab-id>`.
 */
export function registerLanguage(
  contribution: LanguageContribution,
  options: { contributed?: boolean } = {},
): void {
  const id = contribution?.id;
  const wellFormed = options.contributed ? isContributedLanguageId(id) : isBuiltInLanguageId(id);
  if (!wellFormed) {
    fail(
      String(id),
      options.contributed
        ? 'a plugin language id is "<pluginId>:<id>" in lowercase kebab-case.'
        : "a built-in language id is lowercase kebab-case.",
    );
  }
  if (builtIns.has(id) || contributed.has(id)) fail(id, "a language with this id is registered.");
  if (!Array.isArray(contribution.extensions) || contribution.extensions.length === 0) {
    fail(id, "it declares no file extension.");
  }
  if (typeof contribution.detect !== "function") fail(id, "it has no detect().");
  if (typeof contribution.validate !== "function") fail(id, "it has no validate().");
  const guide: unknown = contribution.guide;
  if (typeof guide !== "function" && (typeof guide !== "string" || guide.trim() === "")) {
    fail(id, "it has no guide.");
  }
  const entry: Entry = { contribution, builtIn: !options.contributed };
  (options.contributed ? contributed : builtIns).set(id, entry);
  notifyChanged();
}

export function unregisterLanguage(id: string): void {
  if (builtIns.delete(id) || contributed.delete(id)) notifyChanged();
}

export function getLanguage(id: string): LanguageContribution | undefined {
  return (builtIns.get(id) ?? contributed.get(id))?.contribution;
}

export function isBuiltInLanguage(id: string): boolean {
  return builtIns.has(id);
}

/** Every registered language, built-ins first; a new identity after every change. */
export function allLanguages(): readonly {
  contribution: LanguageContribution;
  builtIn: boolean;
}[] {
  return snapshot;
}

export function subscribeLanguages(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
