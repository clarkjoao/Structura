import { describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import { kindContextFor } from "../context";
import { guidedKind } from "./guided.kind";
import { parseMermaid } from "./guided.mermaid.parse";
import { buildOutline } from "./guided.outline.build";
import { readGuided } from "./guided.model";

/**
 * A journey with no start yet — the empty guided diagram an agent renders into (ADR-0017) —
 * takes the Mermaid block's start, instead of losing it.
 */
function emptyJourney() {
  const store = createTestDiagramStore();
  const created = store
    .getState()
    .addDiagram("Saga", "context", undefined, null, undefined, { kind: guidedKind.id });
  store.getState().openDiagram(created.id);
  const diagram = () => store.getState().diagrams[created.id]!;
  const add = (text: string) => {
    const built = buildOutline(diagram(), parseMermaid(text), [], kindContextFor(diagram()));
    if (!("edit" in built)) throw new Error(JSON.stringify(built));
    store.getState().applyKindEdit(built.edit);
    return built;
  };
  return { diagram, add };
}

describe("a Mermaid start on a journey that has none", () => {
  const TEXT = [
    "swimlane-beta LR",
    "  subgraph cliente [Cliente]",
    "    compra([Finaliza compra])",
    "  end",
    "  subgraph pedidos [Pedidos]",
    "    cria[Cria pedido]",
    "  end",
    "  compra --> cria",
    "  %% phases: compra=Captura",
  ].join("\n");

  it("becomes the journey's start, in its lane, with its phase", () => {
    const j = emptyJourney();
    const built = j.add(TEXT);
    const reading = readGuided(j.diagram());
    expect(reading.starts.map((s) => s.name)).toEqual(["Finaliza compra"]);
    const start = reading.starts[0]!;
    const lane = reading.lanes.find((l) => l.id === reading.laneOf.get(start.id));
    expect(lane?.name).toBe("Cliente");
    expect(start.kindProps?.phase).toBe("Captura");
    const next = reading.outgoing.get(start.id)?.map((c) => reading.steps.get(c.targetId)?.name);
    expect(next).toEqual(["Cria pedido"]);
    expect(built.added.steps).toBe(2);
  });

  it("is not added again once the journey has a start", () => {
    const j = emptyJourney();
    j.add(TEXT);
    j.add(
      "swimlane-beta LR\n  subgraph x [Cliente]\n    s([Outro início])\n  end\n  s --> b[Mais]",
    );
    expect(readGuided(j.diagram()).starts.map((s) => s.name)).toEqual(["Finaliza compra"]);
  });
});
