import { afterEach, describe, expect, it } from "vitest";
import type { LanguageContribution } from "./language.types";
import {
  allLanguages,
  getLanguage,
  isBuiltInLanguage,
  registerLanguage,
  subscribeLanguages,
  unregisterLanguage,
} from "./registry";

const sample = (overrides: Partial<LanguageContribution> = {}): LanguageContribution => ({
  id: "sample",
  label: { text: "Sample" },
  extensions: ["smp"],
  mime: "text/plain",
  detect: () => false,
  validate: () => [],
  guide: "# Sample",
  ...overrides,
});

const registered: string[] = [];
function register(contribution: LanguageContribution, contributed = false): void {
  registerLanguage(contribution, { contributed });
  registered.push(contribution.id);
}

afterEach(() => {
  for (const id of registered.splice(0)) unregisterLanguage(id);
});

describe("language registry", () => {
  it("registers a built-in and a plugin language, built-ins first", () => {
    register(sample({ id: "acme:calm" }), true);
    register(sample());
    expect(allLanguages().map((entry) => entry.contribution.id)).toEqual(["sample", "acme:calm"]);
    expect(isBuiltInLanguage("sample")).toBe(true);
    expect(isBuiltInLanguage("acme:calm")).toBe(false);
  });

  it("refuses a duplicate id and keeps the first", () => {
    const first = sample();
    register(first);
    expect(() => registerLanguage(sample({ guide: "# Other" }))).toThrow(/"sample"/);
    expect(getLanguage("sample")).toBe(first);
  });

  it.each([
    ["a built-in id with a colon", sample({ id: "acme:calm" }), false],
    ["a plugin id without its plugin", sample({ id: "calm" }), true],
    ["an upper-case id", sample({ id: "Mermaid" }), false],
  ])("refuses %s", (_name, contribution, contributed) => {
    expect(() => registerLanguage(contribution, { contributed })).toThrow();
    expect(allLanguages()).toHaveLength(0);
  });

  it.each([
    ["no extension", { extensions: [] }],
    ["no detect", { detect: undefined }],
    ["no validate", { validate: undefined }],
    ["an empty guide", { guide: "  " }],
  ])("refuses a language with %s and leaves the registry unchanged", (_name, overrides) => {
    const broken = { ...sample(), ...overrides } as LanguageContribution;
    expect(() => registerLanguage(broken)).toThrow();
    expect(allLanguages()).toHaveLength(0);
  });

  it("notifies subscribers on register and unregister", () => {
    let calls = 0;
    const unsubscribe = subscribeLanguages(() => calls++);
    register(sample());
    unregisterLanguage("sample");
    registered.splice(0);
    unsubscribe();
    expect(calls).toBe(2);
  });
});
