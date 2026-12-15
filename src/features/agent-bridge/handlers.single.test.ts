import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "@/infrastructure/i18n";
import "@/features/elements/bootstrap";
import { useDiagramStore } from "@/features/diagram";
import { registerBuiltInLanguages } from "@/features/languages/bootstrap";
import { createBridgeHandlers } from "./handlers";

vi.mock("@/features/canvas/layout/layoutScopedNodes", () => ({
  layoutScopedNodes: vi.fn(async () => true),
}));

const TEXT =
  'C4Container\n  Container(api, "API", "Go")\n  ContainerDb(db, "Orders DB", "PostgreSQL")\n  Rel(api, db, "reads", "SQL")';

beforeAll(() => registerBuiltInLanguages());

/** An embed's one diagram, and another the host must not reach (ADR-0018). */
function embed() {
  const store = useDiagramStore.getState();
  const only = store.addDiagram("Only", "container");
  const other = useDiagramStore.getState().addDiagram("Other", "container");
  useDiagramStore.getState().openDiagram(only.id);
  const navigate = vi.fn();
  const handlers = createBridgeHandlers(navigate, {
    singleDiagramId: only.id,
    screenshots: false,
  });
  return { only, other, navigate, handlers };
}
const count = (id: string) =>
  Object.keys(useDiagramStore.getState().diagrams[id]!.snapshot.components).length;

beforeEach(() => window.history.replaceState({}, "", "/embed-editor.html"));

describe("the host API in an embed, which has one diagram (ADR-0018)", () => {
  it("lists that diagram alone", async () => {
    const { only, handlers } = embed();
    const listed = await handlers["diagrams.list"]({});
    expect(listed.map((d) => d.id)).toEqual([only.id]);
  });

  it("reads and exports that diagram, and not another", async () => {
    const { only, other, handlers } = embed();
    expect((await handlers["diagrams.get"]({ id: only.id })).id).toBe(only.id);
    await expect(handlers["diagrams.get"]({ id: other.id })).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(
      handlers["diagrams.export"]({ id: other.id, language: "mermaid" }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("adds a render to that diagram, whatever name it is given, without navigating", async () => {
    const { only, navigate, handlers } = embed();
    const before = Object.keys(useDiagramStore.getState().diagrams).length;
    const result = await handlers["diagrams.render"]({
      language: "mermaid",
      text: TEXT,
      newDiagramName: "Ignored",
    });
    expect(result.diagramId).toBe(only.id);
    expect(count(only.id)).toBe(2);
    expect(Object.keys(useDiagramStore.getState().diagrams)).toHaveLength(before);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("will not draw into another diagram", async () => {
    const { other, handlers } = embed();
    await expect(
      handlers["diagrams.render"]({ language: "mermaid", text: TEXT, diagramId: other.id }),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(count(other.id)).toBe(0);
  });

  it("answers a screenshot as unsupported at once, instead of waiting for a canvas it lacks", async () => {
    const { only, handlers } = embed();
    const started = Date.now();
    await expect(handlers["diagrams.screenshot"]({ id: only.id })).rejects.toMatchObject({
      code: "unsupported",
    });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
