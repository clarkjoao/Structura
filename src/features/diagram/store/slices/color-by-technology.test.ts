import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@/features/elements/bootstrap";
import { createTestDiagramStore } from "../test-utils";
import { HISTORY_COALESCE_MS } from "../store.constants";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(technologies: Array<string | undefined>) {
  const store = createTestDiagramStore();
  const diagram = store.getState().addDiagram("Colour", "container");
  store.getState().openDiagram(diagram.id);
  const ids = technologies.map((technology, i) => {
    const a = store.getState().addComponent("system", `A${i}`, null, { x: 0, y: i * 200 });
    const b = store.getState().addComponent("system", `B${i}`, null, { x: 300, y: i * 200 });
    const c = store.getState().addConnection(a.id, b.id, "calls")!;
    if (technology) store.getState().updateConnection(c.id, { technology });
    return c.id;
  });
  vi.advanceTimersByTime(HISTORY_COALESCE_MS + 100);
  const conns = () => store.getState().diagrams[diagram.id]!.snapshot.connections;
  return { store, ids, conns };
}

describe("colorConnectionsByTechnology", () => {
  it("colours uncoloured connections by technology and leaves the rest", () => {
    const { store, ids, conns } = setup(["Kafka", "kafka", "HTTP", undefined, "SQS"]);
    store.getState().updateConnection(ids[4]!, { style: { color: "#ff0000" } });
    vi.advanceTimersByTime(HISTORY_COALESCE_MS + 100);

    expect(store.getState().colorConnectionsByTechnology()).toBe(3);
    const c = conns();
    expect(c[ids[0]!]!.style?.color).toBe(c[ids[1]!]!.style?.color);
    expect(c[ids[2]!]!.style?.color).not.toBe(c[ids[0]!]!.style?.color);
    expect(c[ids[3]!]!.style?.color).toBeUndefined();
    expect(c[ids[4]!]!.style?.color).toBe("#ff0000");
  });

  it("one undo restores every connection", () => {
    const { store, ids, conns } = setup(Array.from({ length: 12 }, (_, i) => `T${i % 3}`));
    store.getState().colorConnectionsByTechnology();
    store.getState().undo();
    for (const id of ids) expect(conns()[id]!.style?.color).toBeUndefined();
  });

  it("with nothing to colour, changes nothing and writes no history", () => {
    const { store } = setup([undefined]);
    const before = store.getState().past.length;
    expect(store.getState().colorConnectionsByTechnology()).toBe(0);
    expect(store.getState().past.length).toBe(before);
  });
});

describe("setTechnologyColor", () => {
  it("colours every connection of the technology, whatever its spelling, as one undo step", () => {
    const { store, ids, conns } = setup(["Kafka", " kafka", "HTTP"]);
    store.getState().updateConnection(ids[1]!, { style: { color: "#ff0000", strokeWidth: 2 } });
    vi.advanceTimersByTime(HISTORY_COALESCE_MS + 100);

    expect(store.getState().setTechnologyColor("KAFKA", "#22C55E")).toBe(2);
    expect(conns()[ids[0]!]!.style?.color).toBe("#22c55e");
    expect(conns()[ids[1]!]!.style).toEqual({ color: "#22c55e", strokeWidth: 2 });
    expect(conns()[ids[2]!]!.style?.color).toBeUndefined();

    store.getState().undo();
    expect(conns()[ids[0]!]!.style?.color).toBeUndefined();
    expect(conns()[ids[1]!]!.style?.color).toBe("#ff0000");
  });

  it("takes the colour away, keeping the rest of the style", () => {
    const { store, ids, conns } = setup(["Kafka", "Kafka"]);
    store.getState().updateConnection(ids[0]!, { style: { color: "#ff0000", strokeWidth: 2 } });
    store.getState().updateConnection(ids[1]!, { style: { color: "#ff0000" } });
    vi.advanceTimersByTime(HISTORY_COALESCE_MS + 100);

    expect(store.getState().setTechnologyColor("kafka", null)).toBe(2);
    expect(conns()[ids[0]!]!.style).toEqual({ strokeWidth: 2 });
    expect(conns()[ids[1]!]!.style).toBeUndefined();
  });

  it("refuses a malformed colour, and writes no history when nothing changes", () => {
    const { store } = setup(["Kafka"]);
    const before = store.getState().past.length;
    expect(store.getState().setTechnologyColor("kafka", "red")).toBe(0);
    expect(store.getState().setTechnologyColor("kafka", null)).toBe(0);
    expect(store.getState().past.length).toBe(before);
  });
});
