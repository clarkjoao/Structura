import { describe, expect, it, vi } from "vitest";

/**
 * The language service reads the registry when called, never at module load (the lesson of
 * `features/llm/registry-snapshot.guard.test.ts`): a lazy chunk that imports the service before
 * the bootstrap ran must still see the languages registered afterwards.
 */
describe("language readers see languages registered after they were imported", () => {
  it("resolves the registry at call time", async () => {
    vi.resetModules();
    const service = await import("./service");
    const detect = await import("./detect");
    expect(service.listLanguages()).toEqual([]);
    expect(detect.detectLanguage("flowchart LR\n  A --> B")).toBeNull();

    const { registerBuiltInLanguages } = await import("./bootstrap");
    registerBuiltInLanguages();
    registerBuiltInLanguages(); // idempotent

    expect(service.listLanguages().map((l) => l.id)).toEqual(["mermaid"]);
    expect(detect.detectLanguage("flowchart LR\n  A --> B")?.id).toBe("mermaid");
  });
});
