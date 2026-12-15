import { afterEach, describe, expect, it, vi } from "vitest";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import type { LanguageContribution } from "@/features/languages/language.types";
import { registerLanguage, unregisterLanguage } from "@/features/languages/registry";
import {
  findImportersForFile,
  getExporterContribution,
  getIoRegistrySnapshot,
  registerImporterContribution,
  unregisterImporterContribution,
} from "./io-registry";

const calm: LanguageContribution = {
  id: "acme-calm:calm",
  label: { text: { en: "CALM", "pt-BR": "CALM" } },
  extensions: ["calm.json", "json"],
  mime: "application/json",
  detect: (text) => text.includes('"nodes"'),
  validate: () => [],
  parse: () => ({ components: [], connections: [], warnings: [] }),
  serialize: () => "{}",
  guide: "# CALM",
};

afterEach(() => {
  unregisterLanguage(calm.id);
  unregisterImporterContribution("acme/json");
  vi.restoreAllMocks();
});

describe("languages in the import and export menus (ADR-0015)", () => {
  it("offers a plugin language as an importer and an exporter", () => {
    registerLanguage(calm, { contributed: true });
    const { importers, exporters } = getIoRegistrySnapshot();
    expect(importers.map((i) => i.id)).toContain("language:acme-calm:calm");
    expect(exporters.find((e) => e.id === "language:acme-calm:calm")).toMatchObject({
      label: { en: "CALM" },
      extension: "calm.json",
      mime: "application/json",
    });
    // The extension is shared with every JSON file; the language's detect decides.
    expect(findImportersForFile("shop.json", '{ "nodes": [] }').map((i) => i.id)).toContain(
      "language:acme-calm:calm",
    );
    expect(findImportersForFile("package.json", "{}").map((i) => i.id)).not.toContain(
      "language:acme-calm:calm",
    );
    expect(getExporterContribution("language:acme-calm:calm")?.export).toBeTypeOf("function");
  });

  it("removes the entries when the language goes away", () => {
    registerLanguage(calm, { contributed: true });
    unregisterLanguage(calm.id);
    expect(getIoRegistrySnapshot().importers.map((i) => i.id)).not.toContain(
      "language:acme-calm:calm",
    );
  });

  it("does not add entries for built-in languages", () => {
    registerBuiltInLanguages();
    const ids = getIoRegistrySnapshot().importers.map((i) => i.id);
    expect(ids).not.toContain("language:mermaid");
  });

  it("warns once when a language and an importer read the same extension", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    registerImporterContribution({
      id: "acme/json",
      label: "JSON",
      extensions: ["json"],
      import: () => ({ components: [], connections: [], warnings: [] }),
    });
    registerLanguage(calm, { contributed: true });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(getIoRegistrySnapshot().importers.map((i) => i.id)).toEqual(
      expect.arrayContaining(["acme/json", "language:acme-calm:calm"]),
    );
  });
});
