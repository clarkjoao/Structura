import { beforeEach, describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import type { Diagram } from "@/features/diagram/model/diagram.types";
import type { KindEdit } from "@/features/diagram/model/kind-edit.types";
import { kindCommandContextFor, kindContextFor } from "../context";
import { getDiagramKind } from "../registry";
import { registerBuiltInDiagramKinds } from "../bootstrap";
import { contextMapKind } from "./context-map.kind";
import { patternOf, readContextMap } from "./context-map.model";

beforeEach(() => registerBuiltInDiagramKinds());

/** A context-map diagram in a test store, edited by kind edits as the canvas applies them. */
function harness() {
  const store = createTestDiagramStore();
  const created = store
    .getState()
    .addDiagram("Map", "context", undefined, null, undefined, { kind: contextMapKind.id });
  store.getState().openDiagram(created.id);
  const diagram = (): Diagram => store.getState().diagrams[created.id]!;
  const apply = (edit: KindEdit) => store.getState().applyKindEdit(edit, { history: false });
  const ctx = () => ({ ...kindCommandContextFor(diagram(), []) });
  return { diagram, apply, ctx };
}

describe("context-map kind", () => {
  it("is registered, creatable and conforms whatever is drawn", () => {
    expect(getDiagramKind("context-map")).toBe(contextMapKind);
    const h = harness();
    expect(contextMapKind.conforms(h.diagram(), kindContextFor(h.diagram()))).toEqual([]);
  });

  it("recognises patterns by name, abbreviation, language and punctuation", () => {
    expect(patternOf("Customer/Supplier")?.id).toBe("customer-supplier");
    expect(patternOf("cliente fornecedor")?.id).toBe("customer-supplier");
    expect(patternOf("ACL")?.id).toBe("anti-corruption-layer");
    expect(patternOf("Camada anticorrupção")?.id).toBe("anti-corruption-layer");
    expect(patternOf("Shared-Kernel")?.id).toBe("shared-kernel");
    expect(patternOf("  open  host  service ")?.id).toBe("open-host-service");
    expect(patternOf("calls")).toBeNull();
    expect(patternOf(undefined)).toBeNull();
    expect(patternOf("Partnership")?.directed).toBe(false);
    expect(patternOf("Conformist")?.directed).toBe(true);
  });

  it("creates two contexts and a Customer/Supplier relationship", () => {
    const h = harness();
    h.apply(contextMapKind.create!(kindContextFor(h.diagram())).edit);
    const reading = readContextMap(h.diagram());
    expect(reading.contexts).toHaveLength(2);
    expect(reading.contexts.every((c) => c.type === "panel")).toBe(true);
    expect(reading.relations).toHaveLength(1);
    expect(reading.relations[0].pattern?.id).toBe("customer-supplier");
    expect(contextMapKind.checks!(h.diagram())).toEqual([]);
  });

  it("builds a map from text: contexts with domains, relationships, and auto-declared contexts", () => {
    const h = harness();
    const text = [
      "# the sales side",
      "Orders [Sales]",
      "Billing [Finance]",
      "Orders -> Billing : Customer/Supplier",
      "Orders <-> Inventory : Partnership",
      "Legacy -> Orders : ACL",
    ].join("\n");
    const outcome = contextMapKind.textCapture!.build(h.ctx(), text);
    expect("edit" in outcome).toBe(true);
    if (!("edit" in outcome)) return;
    expect(outcome.nodeCount).toBe(4);
    h.apply(outcome.edit);
    const reading = readContextMap(h.diagram());
    const byName = Object.fromEntries(reading.contexts.map((c) => [c.name, c]));
    expect(Object.keys(byName).sort()).toEqual(["Billing", "Inventory", "Legacy", "Orders"]);
    expect(byName.Orders).toMatchObject({ boundaryType: "bounded-context", domain: "Sales" });
    expect(byName.Billing).toMatchObject({ domain: "Finance" });
    expect(reading.relations.map((r) => [r.from.name, r.to.name, r.pattern?.id])).toEqual(
      expect.arrayContaining([
        ["Orders", "Billing", "customer-supplier"],
        ["Orders", "Inventory", "partnership"],
        ["Legacy", "Orders", "anti-corruption-layer"],
      ]),
    );
  });

  it("reuses what is drawn, adds only what is new, and skips a relationship already there", () => {
    const h = harness();
    const first = contextMapKind.textCapture!.build(h.ctx(), "A -> B : Conformist");
    if ("edit" in first) h.apply(first.edit);
    const again = contextMapKind.textCapture!.build(h.ctx(), "A -> B : Conformist\nC [Domain]");
    expect("edit" in again).toBe(true);
    if (!("edit" in again)) return;
    expect(again.nodeCount).toBe(1);
    expect(again.edit.connect).toBeUndefined();
    h.apply(again.edit);
    expect(readContextMap(h.diagram()).contexts).toHaveLength(3);
    const same = contextMapKind.textCapture!.build(h.ctx(), "A -> B : Conformist");
    expect("refused" in same).toBe(true);
  });

  it("reports an unknown pattern, a directed pattern written as <->, and a self relation, by line", () => {
    const h = harness();
    const outcome = contextMapKind.textCapture!.build(
      h.ctx(),
      ["A -> B : calls", "A <-> B : Customer/Supplier", "A -> A : Partnership", "A => B : x"].join(
        "\n",
      ),
    );
    expect("errors" in outcome).toBe(true);
    if (!("errors" in outcome)) return;
    expect(outcome.errors.map((e) => [e.line, (e.message as { key: string }).key])).toEqual([
      [1, "diagramKinds.contextMap.errors.unknownPattern"],
      [2, "diagramKinds.contextMap.errors.needsDirection"],
      [3, "diagramKinds.contextMap.errors.selfRelation"],
      [4, "diagramKinds.contextMap.errors.unreadLine"],
    ]);
  });

  it("marks a relationship that names no pattern, quietly", () => {
    const h = harness();
    const built = contextMapKind.textCapture!.build(h.ctx(), "A [X]\nB [X]\nA -> B : Partnership");
    if ("edit" in built) h.apply(built.edit);
    const connection = readContextMap(h.diagram()).relations[0].connection;
    h.apply({ relabel: [{ id: connection.id, label: "uses" }] });
    expect(contextMapKind.checks!(h.diagram())).toEqual([
      expect.objectContaining({ code: "noPattern", elementId: connection.id, onConnection: true }),
    ]);
  });

  it("writes the map back as the text it reads", () => {
    const h = harness();
    const source = "Orders [Sales]\nBilling\n\nOrders -> Billing : Customer/Supplier";
    const built = contextMapKind.textCapture!.build(h.ctx(), source);
    if ("edit" in built) h.apply(built.edit);
    const written = contextMapKind.textCapture!.serialize(h.diagram(), kindContextFor(h.diagram()));
    expect(written).toBe(source);
    // And reading it again changes nothing.
    expect("refused" in contextMapKind.textCapture!.build(h.ctx(), written)).toBe(true);
  });

  it("inserts a bounded context or an external system from the palette", () => {
    const h = harness();
    const panel = contextMapKind.insert!(h.ctx(), { type: "panel" });
    expect("edit" in panel && panel.edit.add?.[0]).toMatchObject({
      type: "panel",
      boundaryType: "bounded-context",
    });
    const system = contextMapKind.insert!(h.ctx(), { type: "system" });
    expect("edit" in system && system.edit.add?.[0]).toMatchObject({ type: "system" });
  });
});

describe("context-map arrangement", () => {
  it("puts upstream to the left of downstream and stacks a column", async () => {
    const h = harness();
    const built = contextMapKind.textCapture!.build(
      h.ctx(),
      ["A -> B : Customer/Supplier", "B -> C : Conformist", "A -> D : ACL", "E [Lonely]"].join(
        "\n",
      ),
    );
    if ("edit" in built) h.apply(built.edit);
    const { layouts } = await contextMapKind.arrange!(h.diagram(), kindContextFor(h.diagram()), {
      measured: {},
      gaps: { layer: 100, node: 40 },
    });
    const x = (name: string) => {
      const id = readContextMap(h.diagram()).contexts.find((c) => c.name === name)!.id;
      return layouts.find((l) => l.elementId === id)!;
    };
    expect(x("A").x).toBeLessThan(x("B").x);
    expect(x("B").x).toBeLessThan(x("C").x);
    expect(x("D").x).toBe(x("B").x);
    expect(x("D").y).not.toBe(x("B").y);
    expect(x("E").x).toBe(x("A").x);
  });

  it("does not loop on a relationship cycle", async () => {
    const h = harness();
    const built = contextMapKind.textCapture!.build(
      h.ctx(),
      "A -> B : Conformist\nB -> A : Conformist",
    );
    if ("edit" in built) h.apply(built.edit);
    const { layouts } = await contextMapKind.arrange!(h.diagram(), kindContextFor(h.diagram()), {
      measured: {},
      gaps: { layer: 100, node: 40 },
    });
    expect(layouts).toHaveLength(2);
  });
});
