import { describe, expect, it } from "vitest";
import type { AdrRecord } from "@/features/diagram/model/adr.types";
import { useDiagramStore } from "@/features/diagram";
import { mergeAdrs, readAdrsField } from "./merge-adrs";
import { diagramStoreWorkspaceEqualsForFolderSync } from "./workspace-folder-sync-equality";
import { manifestSemanticFingerprint } from "./workspace-manifest-fingerprint";

function adr(id: string, updatedAt: number, title = id): AdrRecord {
  return {
    id,
    number: 1,
    title,
    status: "proposed",
    context: "",
    decision: "",
    consequences: "",
    links: [],
    createdAt: 1,
    updatedAt,
  };
}

describe("readAdrsField", () => {
  it("is undefined for a manifest written before ADRs existed", () => {
    expect(readAdrsField({})).toBeUndefined();
    expect(readAdrsField({ adrs: [] })).toBeUndefined();
    expect(readAdrsField({ adrs: "x" })).toBeUndefined();
  });

  it("returns the records, empty included", () => {
    expect(readAdrsField({ adrs: {} })).toEqual({});
    expect(readAdrsField({ adrs: { a: adr("a", 1) } })).toEqual({ a: adr("a", 1) });
  });
});

describe("mergeAdrs", () => {
  it("keeps local-only and remote-only records", () => {
    expect(Object.keys(mergeAdrs({ a: adr("a", 1) }, { b: adr("b", 1) })).sort()).toEqual([
      "a",
      "b",
    ]);
  });

  it("keeps the newer updatedAt per id", () => {
    const merged = mergeAdrs(
      { a: adr("a", 5, "local"), b: adr("b", 1, "local") },
      { a: adr("a", 3, "remote"), b: adr("b", 9, "remote") },
    );
    expect(merged.a?.title).toBe("local");
    expect(merged.b?.title).toBe("remote");
  });
});

describe("folder sync change detection for ADRs", () => {
  const base = { diagramIds: ["d"], services: {}, folders: {}, activeDiagramId: null };

  it("a changed ADR changes the manifest fingerprint", () => {
    const a = manifestSemanticFingerprint({ ...base, elementPresets: {}, iconLibrary: {} });
    const b = manifestSemanticFingerprint({
      ...base,
      elementPresets: {},
      iconLibrary: {},
      adrs: { x: adr("x", 1) },
    });
    expect(b).not.toBe(a);
  });

  it("a missing adrs equals an empty one", () => {
    const a = manifestSemanticFingerprint({ ...base, elementPresets: {}, iconLibrary: {} });
    const b = manifestSemanticFingerprint({
      ...base,
      elementPresets: {},
      iconLibrary: {},
      adrs: {},
    });
    expect(b).toBe(a);
  });

  it("an ADR edit is a workspace change to write", () => {
    const prev = useDiagramStore.getState();
    expect(diagramStoreWorkspaceEqualsForFolderSync(prev, prev)).toBe(true);
    expect(
      diagramStoreWorkspaceEqualsForFolderSync({ ...prev, adrs: { x: adr("x", 1) } }, prev),
    ).toBe(false);
  });
});
