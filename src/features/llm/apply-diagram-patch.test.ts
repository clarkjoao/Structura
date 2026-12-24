import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { registerBuiltInDiagramKinds } from "@/features/diagram-kinds/bootstrap";
import { createKindDiagram } from "@/features/diagram-kinds/actions";
import {
  applyDiagramPatchAction,
  computeGridPositions,
  resolveRef,
  runCatalogReadActions,
} from "./apply-diagram-patch";

registerBuiltInDiagramKinds();

function active() {
  return useDiagramStore.getState().diagrams[useDiagramStore.getState().activeDiagramId!]!;
}

beforeEach(() => {
  const { diagram } = createKindDiagram({
    name: `Patch ${Math.random()}`,
    level: "context",
    kindId: null,
  });
  useDiagramStore.getState().openDiagram(diagram.id);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe("resolveRef", () => {
  it("resolves @ref:name case-insensitively and leaves anything else alone", () => {
    const map = new Map([["api", "id-1"]]);
    expect(resolveRef("@ref:API", map)).toBe("id-1");
    expect(resolveRef("@REF:api", map)).toBe("id-1");
    expect(resolveRef("plain", map)).toBe("plain");
  });

  it("returns the reference itself when the name is unknown", () => {
    expect(resolveRef("@ref:ghost", new Map())).toBe("@ref:ghost");
  });
});

describe("computeGridPositions", () => {
  it("lays out three per row and honors the start offset", () => {
    expect(computeGridPositions(4, 10, 20)).toEqual([
      { x: 10, y: 20 },
      { x: 330, y: 20 },
      { x: 650, y: 20 },
      { x: 10, y: 180 },
    ]);
  });

  it("returns nothing for zero", () => {
    expect(computeGridPositions(0)).toEqual([]);
  });
});

describe("applyDiagramPatchAction", () => {
  it("adds a node and reports its id", () => {
    const r = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "system", name: "Billing", parentId: null, position: { x: 5, y: 6 } },
    });
    expect(r.addedNodeId).toBeTruthy();
    expect(active().snapshot.components[r.addedNodeId!]?.name).toBe("Billing");
    expect(active().nodeLayouts[r.addedNodeId!]).toMatchObject({ x: 5, y: 6 });
  });

  it("skips a node of an unknown type with a reason and changes nothing", () => {
    const before = Object.keys(active().snapshot.components).length;
    const r = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "not-a-type" as never, name: "X", parentId: null },
    });
    expect(r).toMatchObject({ addedNodeId: null, skipped: true });
    expect(r.skipReason).toContain("not-a-type");
    expect(Object.keys(active().snapshot.components)).toHaveLength(before);
  });

  it("resolves a parent @ref through the name map, and drops an unresolved one to the root", () => {
    const parent = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "panel", name: "Parent", parentId: null },
    }).addedNodeId!;
    const map = new Map([["parent", parent]]);
    const child = applyDiagramPatchAction(
      { type: "ADD_NODE", payload: { nodeType: "system", name: "C", parentId: "@ref:Parent" } },
      map,
    ).addedNodeId!;
    expect(active().snapshot.components[child]?.parentId).toBe(parent);

    const orphan = applyDiagramPatchAction(
      { type: "ADD_NODE", payload: { nodeType: "system", name: "O", parentId: "@ref:ghost" } },
      map,
    ).addedNodeId!;
    expect(active().snapshot.components[orphan]?.parentId).toBeNull();
  });

  it("updates and removes nodes", () => {
    const id = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "system", name: "Old", parentId: null },
    }).addedNodeId!;
    applyDiagramPatchAction({
      type: "UPDATE_NODE",
      payload: { nodeId: id, patch: { name: "New" } },
    });
    expect(active().snapshot.components[id]?.name).toBe("New");
    applyDiagramPatchAction({ type: "REMOVE_NODE", payload: { nodeId: id } });
    expect(active().snapshot.components[id]).toBeUndefined();
  });

  it("adds an edge, applies its patch, and removes it", () => {
    const a = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "system", name: "A", parentId: null },
    }).addedNodeId!;
    const b = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "system", name: "B", parentId: null },
    }).addedNodeId!;
    const r = applyDiagramPatchAction({
      type: "ADD_EDGE",
      payload: { sourceId: a, targetId: b, label: "calls", patch: { technology: "gRPC" } },
    });
    expect(r.addedEdgeId).toBeTruthy();
    expect(active().snapshot.connections[r.addedEdgeId!]).toMatchObject({
      sourceId: a,
      targetId: b,
      label: "calls",
      technology: "gRPC",
    });
    applyDiagramPatchAction({ type: "REMOVE_EDGE", payload: { edgeId: r.addedEdgeId! } });
    expect(active().snapshot.connections[r.addedEdgeId!]).toBeUndefined();
  });

  it("claims no edge when the store refuses the connection", () => {
    const note = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "note", name: "N", parentId: null },
    }).addedNodeId!;
    const b = applyDiagramPatchAction({
      type: "ADD_NODE",
      payload: { nodeType: "system", name: "B", parentId: null },
    }).addedNodeId!;
    const r = applyDiagramPatchAction({
      type: "ADD_EDGE",
      payload: { sourceId: note, targetId: b, label: "x" },
    });
    expect(r.addedEdgeId).toBeNull();
    expect(Object.keys(active().snapshot.connections)).toHaveLength(0);
  });

  it("inserts a known pattern and tolerates an unknown one", () => {
    const before = Object.keys(active().snapshot.components).length;
    const r = applyDiagramPatchAction({
      type: "INSERT_PATTERN",
      payload: { patternId: "sidecar" },
    });
    expect(r.toolResult?.type).toBe("INSERT_PATTERN");
    const created = (r.toolResult?.data as { createdNodes: string[] }).createdNodes;
    expect(created.length).toBeGreaterThan(0);
    expect(Object.keys(active().snapshot.components)).toHaveLength(before + created.length);
    expect(r.addedNodeId).toBe(created[0]);

    const missing = applyDiagramPatchAction({
      type: "INSERT_PATTERN",
      payload: { patternId: "no-such-pattern" },
    });
    expect(missing).toEqual({ addedNodeId: null, addedEdgeId: null });
  });

  it("marks a journey revision as applied elsewhere", () => {
    const r = applyDiagramPatchAction({ type: "REVISE_JOURNEY" } as never);
    expect(r.skipped).toBe(true);
    expect(r.skipReason).toBe("reviewed revision");
  });

  it("answers read-only actions without touching the diagram", () => {
    const snapshotBefore = JSON.stringify(active().snapshot);
    expect(applyDiagramPatchAction({ type: "GET_TAGS" } as never).toolResult?.type).toBe(
      "GET_TAGS",
    );
    expect(applyDiagramPatchAction({ type: "LIST_PATTERNS" } as never).toolResult?.type).toBe(
      "LIST_PATTERNS",
    );
    expect(
      applyDiagramPatchAction({ type: "LIST_ELEMENT_FAMILIES" } as never).toolResult?.type,
    ).toBe("LIST_ELEMENT_FAMILIES");
    expect(JSON.stringify(active().snapshot)).toBe(snapshotBefore);
  });

  it("reports AUTO_LAYOUT as a tool result even with no active diagram", () => {
    useDiagramStore.setState({ activeDiagramId: null });
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    expect(applyDiagramPatchAction({ type: "AUTO_LAYOUT", payload: {} })).toEqual({
      addedNodeId: null,
      addedEdgeId: null,
      toolResult: { type: "AUTO_LAYOUT" },
    });
  });

  it("returns an empty result for an unknown action type", () => {
    expect(applyDiagramPatchAction({ type: "WHAT" } as never)).toEqual({
      addedNodeId: null,
      addedEdgeId: null,
    });
  });
});

describe("runCatalogReadActions", () => {
  it("runs only the read actions, in order, and ignores writes", () => {
    const before = JSON.stringify(active().snapshot);
    const { catalogToolResults } = runCatalogReadActions([
      { type: "ADD_NODE", payload: { nodeType: "system", name: "W", parentId: null } },
      { type: "LIST_PATTERNS" } as never,
      { type: "LIST_ELEMENT_FAMILIES" } as never,
    ]);
    expect(catalogToolResults.map((r) => r.type)).toEqual([
      "LIST_PATTERNS",
      "LIST_ELEMENT_FAMILIES",
    ]);
    expect(JSON.stringify(active().snapshot)).toBe(before);
  });

  it("returns nothing when there is nothing to read", () => {
    expect(runCatalogReadActions([]).catalogToolResults).toEqual([]);
  });
});
