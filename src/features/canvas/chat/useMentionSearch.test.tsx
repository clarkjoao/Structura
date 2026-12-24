import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { useMentionSearch } from "./useMentionSearch";

function seed() {
  const store = useDiagramStore.getState();
  const diagram = store.addDiagram(`Mentions ${Math.random()}`, "container");
  store.openDiagram(diagram.id);
  const add = (type: "container" | "system", name: string) =>
    useDiagramStore.getState().addComponent(type, name, null, { x: 0, y: 0 });
  const api = add("container", "Api");
  const apiDocs = add("container", "Docs for api");
  const db = add("system", "Orders");
  const blank = add("container", "");
  const edge = useDiagramStore.getState().addConnection(api.id, db.id, "reads");
  const unlabeled = useDiagramStore.getState().addConnection(api.id, apiDocs.id, "");
  return { api, apiDocs, db, blank, edge: edge!, unlabeled: unlabeled! };
}

describe("useMentionSearch", () => {
  beforeEach(() => {
    useDiagramStore.setState({ diagrams: {}, activeDiagramId: null });
  });

  it("offers nothing without an open diagram", () => {
    const { result } = renderHook(() => useMentionSearch());
    expect(result.current.allItems).toEqual([]);
    expect(result.current.search("x")).toEqual([]);
  });

  it("lists nodes then edges, each serialized for the model", () => {
    const ids = seed();
    const { result } = renderHook(() => useMentionSearch());
    const items = result.current.allItems;
    expect(items.filter((i) => i.kind === "node")).toHaveLength(4);
    expect(items.filter((i) => i.kind === "edge")).toHaveLength(2);
    expect(items.slice(0, 4).every((i) => i.kind === "node")).toBe(true);

    const node = items.find((i) => i.id === ids.api.id)!;
    expect(node).toMatchObject({ label: "Api", subLabel: "container" });
    expect(node.serialized).toBe(`node id=${ids.api.id} type=container label="Api" parent=none`);

    const edge = items.find((i) => i.id === ids.edge.id)!;
    expect(edge).toMatchObject({ label: "reads", subLabel: "Api -> Orders" });
    expect(edge.serialized).toContain(`source=${ids.api.id} target=${ids.db.id} label="reads"`);
  });

  it("names an unlabeled edge after its ends and an unnamed node after its id", () => {
    const ids = seed();
    const { result } = renderHook(() => useMentionSearch());
    const edge = result.current.allItems.find((i) => i.id === ids.unlabeled.id)!;
    expect(edge.label).toBe("Api -> Docs for api");
    const blank = result.current.allItems.find((i) => i.id === ids.blank.id)!;
    expect(blank.label).toBe(ids.blank.id);
  });

  it("returns the first eight items for an empty query", () => {
    seed();
    const { result } = renderHook(() => useMentionSearch());
    expect(result.current.search("  ")).toEqual(result.current.allItems.slice(0, 8));
    expect(result.current.search("")).toHaveLength(6);
  });

  it("matches label or type, case-insensitively, best match first", () => {
    seed();
    const { result } = renderHook(() => useMentionSearch());
    const labels = result.current.search("API").map((i) => i.label);
    expect(labels[0]).toBe("Api");
    expect(labels.indexOf("Docs for api")).toBeGreaterThan(0);
    expect(result.current.search("system").map((i) => i.label)).toEqual(["Orders"]);
    expect(result.current.search("zzz")).toEqual([]);
  });

  it("breaks ties alphabetically", () => {
    seed();
    const { result } = renderHook(() => useMentionSearch());
    const labels = result.current
      .search("container")
      .filter((i) => i.kind === "node")
      .map((i) => i.label);
    expect(labels.length).toBeGreaterThan(1);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
  });

  it("follows the diagram when its contents change", () => {
    seed();
    const { result } = renderHook(() => useMentionSearch());
    const before = result.current.allItems.length;
    act(() => {
      useDiagramStore.getState().addComponent("container", "Late", null, { x: 0, y: 0 });
    });
    expect(result.current.allItems.length).toBe(before + 1);
  });
});
