import type { PluginStorage } from "./types/plugin.types";

/**
 * The last CALM JSON the plugin drew, so the pane can show it as written (its metadata, controls and
 * flows included) instead of the lossy JSON a drawn diagram exports. An import does not say which diagram it drew into, so
 * the pane recognises it by what it drew: the names of the elements. Kept in the plugin's storage.
 */
interface LastImport {
  source: string;
  /** The drawn elements' names, sorted. */
  names: string[];
}

const KEY = "last-import";
let storage: PluginStorage | undefined;

export function setStorage(next: PluginStorage | undefined): void {
  storage = next;
}

const sorted = (names: readonly string[]): string[] => [...names].sort();

/** Forgets the remembered file: the user asked to start from the diagram. */
export function forgetImport(): Promise<void> {
  return storage?.remove(KEY).catch(() => undefined) ?? Promise.resolve();
}

export function rememberImport(source: string, names: readonly string[]): void {
  void storage?.set<LastImport>(KEY, { source, names: sorted(names) }).catch(() => undefined);
}

/** The remembered file, when what the diagram holds is exactly what it drew. */
export async function recallImport(names: readonly string[]): Promise<string | null> {
  const last = await storage?.get<LastImport>(KEY).catch(() => null);
  if (!last) return null;
  const now = sorted(names);
  return last.names.length === now.length && last.names.every((name, i) => name === now[i])
    ? last.source
    : null;
}
