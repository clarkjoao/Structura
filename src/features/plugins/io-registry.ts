import { allLanguages, subscribeLanguages } from "@/features/languages/registry";
import type { LanguageContribution } from "@/features/languages/language.types";
import type {
  ExporterContribution,
  ImporterContribution,
  LocalizedText,
  WorkspaceImporterContribution,
} from "./plugin.types";

/** A workspace importer, with whether a panel is its plugin's (the pane it may open). */
export type RegisteredWorkspaceImporter = WorkspaceImporterContribution & {
  ownsPanel(panelId: string): boolean;
};

/**
 * Registry for plugin importers/exporters. Built-in formats stay on the
 * `DiagramExportFormat` union in `lib/export-service`; plugin contributions are offered
 * alongside them by the import/export UI (which subscribes here for reactivity).
 */

const importers = new Map<string, ImporterContribution>();
const exporters = new Map<string, ExporterContribution>();
const workspaceImporters = new Map<string, RegisteredWorkspaceImporter>();
const listeners = new Set<() => void>();

interface IoRegistrySnapshot {
  importers: ImporterContribution[];
  exporters: ExporterContribution[];
  workspaceImporters: RegisteredWorkspaceImporter[];
}

let snapshot: IoRegistrySnapshot = { importers: [], exporters: [], workspaceImporters: [] };

/** Prefix of the importer/exporter entries derived from a language (ADR-0015). */
export const LANGUAGE_ENTRY_PREFIX = "language:";

function languageLabel(language: LanguageContribution): LocalizedText {
  return "text" in language.label ? language.label.text : language.id;
}

/**
 * A plugin language with `parse` is offered as an importer, one with `serialize` as an
 * exporter, from the same contribution (ADR-0015). Built-in languages keep the menu entries
 * they already have, so only plugin languages are derived here.
 */
function languageEntries(): {
  importers: ImporterContribution[];
  exporters: ExporterContribution[];
} {
  const derivedImporters: ImporterContribution[] = [];
  const derivedExporters: ExporterContribution[] = [];
  for (const { contribution: language, builtIn } of allLanguages()) {
    if (builtIn) continue;
    const { parse, serialize } = language;
    if (parse) {
      derivedImporters.push({
        id: `${LANGUAGE_ENTRY_PREFIX}${language.id}`,
        label: languageLabel(language),
        extensions: language.extensions,
        // A shared extension (`yaml`, `json`) says little; the language's own recognition decides.
        canImport: (_fileName, contents) => language.detect(contents),
        import: (contents, ctx) => parse.call(language, contents, ctx),
      });
    }
    if (serialize) {
      derivedExporters.push({
        id: `${LANGUAGE_ENTRY_PREFIX}${language.id}`,
        label: languageLabel(language),
        extension: language.extensions[0],
        mime: language.mime,
        export: (diagram) => serialize.call(language, diagram),
      });
    }
  }
  return { importers: derivedImporters, exporters: derivedExporters };
}

const warnedOverlaps = new Set<string>();

function warnOverlaps(derived: ImporterContribution[]): void {
  for (const entry of derived) {
    for (const importer of importers.values()) {
      const shared = entry.extensions.filter((e) => importer.extensions.includes(e));
      const key = `${entry.id}|${importer.id}`;
      if (shared.length === 0 || warnedOverlaps.has(key)) continue;
      warnedOverlaps.add(key);
      console.warn(
        `[plugins] The language "${entry.id}" and the importer "${importer.id}" both read .${shared.join(", .")}; both are offered.`,
      );
    }
  }
}

function notifyChanged(): void {
  const derived = languageEntries();
  warnOverlaps(derived.importers);
  snapshot = {
    importers: [...importers.values(), ...derived.importers],
    exporters: [...exporters.values(), ...derived.exporters],
    workspaceImporters: [...workspaceImporters.values()],
  };
  for (const listener of listeners) listener();
}

// Kept current by the language registry; the first pass picks up languages registered before
// this module loaded.
subscribeLanguages(notifyChanged);
notifyChanged();

export function registerWorkspaceImporterContribution(
  contribution: RegisteredWorkspaceImporter,
): void {
  if (workspaceImporters.has(contribution.id)) {
    throw new Error(
      `[plugins] A workspace importer with id "${contribution.id}" is already registered.`,
    );
  }
  workspaceImporters.set(contribution.id, contribution);
  notifyChanged();
}

export function unregisterWorkspaceImporterContribution(id: string): void {
  if (workspaceImporters.delete(id)) notifyChanged();
}

export function registerImporterContribution(contribution: ImporterContribution): void {
  if (importers.has(contribution.id)) {
    throw new Error(`[plugins] An importer with id "${contribution.id}" is already registered.`);
  }
  importers.set(contribution.id, contribution);
  notifyChanged();
}

export function registerExporterContribution(contribution: ExporterContribution): void {
  if (exporters.has(contribution.id)) {
    throw new Error(`[plugins] An exporter with id "${contribution.id}" is already registered.`);
  }
  exporters.set(contribution.id, contribution);
  notifyChanged();
}

export function unregisterImporterContribution(id: string): void {
  if (importers.delete(id)) notifyChanged();
}

export function unregisterExporterContribution(id: string): void {
  if (exporters.delete(id)) notifyChanged();
}

export function getImporterContribution(id: string): ImporterContribution | undefined {
  return importers.get(id) ?? snapshot.importers.find((importer) => importer.id === id);
}

export function getExporterContribution(id: string): ExporterContribution | undefined {
  return exporters.get(id) ?? snapshot.exporters.find((exporter) => exporter.id === id);
}

/** Stable snapshot for useSyncExternalStore; new identity after every change. */
export function getIoRegistrySnapshot(): IoRegistrySnapshot {
  return snapshot;
}

export function subscribeIoRegistry(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Importers able to handle the given file, by extension and optional content sniffing. */
export function findImportersForFile(fileName: string, contents: string): ImporterContribution[] {
  const extension = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
  return snapshot.importers.filter((importer) => {
    if (!importer.extensions.map((e) => e.toLowerCase()).includes(extension)) return false;
    return importer.canImport ? importer.canImport(fileName, contents) : true;
  });
}
