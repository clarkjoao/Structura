import { describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import { kindContextFor } from "../context";
import { guidedKind } from "./guided.kind";
import { parseMermaid } from "./guided.mermaid.parse";
import { buildOutline } from "./guided.outline.build";
import { deriveGuidedFlow } from "./guided.derive";

/**
 * Edges across lanes take the cross axis (ADR-0013 amendment): down into a later lane, up — back —
 * into an earlier one, so a decision's two exits and a compensation do not cross.
 */
function journey(text: string) {
  const store = createTestDiagramStore();
  const created = store
    .getState()
    .addDiagram("Saga", "context", undefined, null, undefined, { kind: guidedKind.id });
  store.getState().openDiagram(created.id);
  const diagram = () => store.getState().diagrams[created.id]!;
  const built = buildOutline(diagram(), parseMermaid(text), [], kindContextFor(diagram()));
  if (!("edit" in built)) throw new Error(JSON.stringify(built));
  store.getState().applyKindEdit(built.edit);
  const derived = deriveGuidedFlow(diagram(), kindContextFor(diagram()));
  if (derived) store.getState().applyKindEdit(derived, { history: false });
  const name = (id: string) => diagram().snapshot.components[id]?.name;
  const sides = () =>
    Object.fromEntries(
      Object.values(diagram().snapshot.connections).map((c) => [
        `${name(c.sourceId)} -> ${name(c.targetId)}`,
        [c.sourceSide ?? "main", c.targetSide ?? "main"],
      ]),
    );
  return { diagram, sides, store };
}

const SAGA = [
  "swimlane-beta LR",
  "  subgraph estoque [Estoque]",
  "    reserva{Há estoque?}",
  "    repoe[Repõe estoque]",
  "  end",
  "  subgraph pagamento [Pagamento]",
  "    cobra{Pago?}",
  "    nota[Emite nota]",
  "  end",
  "  reserva -->|sim| cobra",
  "  cobra -->|não| repoe",
  "  cobra -->|sim| nota",
].join("\n");

describe("guided edge sides", () => {
  it("drops into a later lane, climbs back into an earlier one, keeps a lane's own edges", () => {
    const { sides } = journey(SAGA);
    expect(sides()).toEqual({
      "Há estoque? -> Pago?": ["bottom", "main"],
      "Pago? -> Repõe estoque": ["top", "main"],
      "Pago? -> Emite nota": ["main", "main"],
    });
  });

  it("turns with the reading direction", () => {
    // A new journey takes its direction from the header.
    const { sides } = journey(SAGA.replace("swimlane-beta LR", "swimlane-beta TB"));
    expect(sides()["Há estoque? -> Pago?"]).toEqual(["right", "main"]);
    expect(sides()["Pago? -> Repõe estoque"]).toEqual(["left", "main"]);
  });

  it("never lets an edge in share a point with an edge out", () => {
    // Há estoque? takes "Cria pedido" in and sends "não" back up: in on the left, out on top.
    const { sides } = journey(
      [
        "swimlane-beta LR",
        "  subgraph p [Pedidos]",
        "    cria[Cria pedido]",
        "    cancela[Cancela pedido]",
        "  end",
        "  subgraph e [Estoque]",
        "    reserva{Há estoque?}",
        "  end",
        "  cria --> reserva",
        "  reserva -->|não| cancela",
      ].join("\n"),
    );
    expect(sides()).toEqual({
      "Cria pedido -> Há estoque?": ["bottom", "main"],
      "Há estoque? -> Cancela pedido": ["top", "main"],
    });
  });

  it("is stable: a second derivation changes nothing", () => {
    const { diagram } = journey(SAGA);
    expect(deriveGuidedFlow(diagram(), kindContextFor(diagram()))).toBeNull();
  });
});
