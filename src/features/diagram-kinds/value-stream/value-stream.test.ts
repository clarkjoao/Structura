import { beforeEach, describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import type { Diagram } from "@/features/diagram/model/diagram.types";
import type { KindEdit } from "@/features/diagram/model/kind-edit.types";
import { kindCommandContextFor, kindContextFor } from "../context";
import { registerBuiltInDiagramKinds } from "../bootstrap";
import { getDiagramKind } from "../registry";
import { valueStreamKind } from "./value-stream.kind";
import {
  formatDuration,
  metricsLine,
  metricsOf,
  parseDuration,
  readValueStream,
  totalsOf,
} from "./value-stream.model";

beforeEach(() => registerBuiltInDiagramKinds());

function harness() {
  const store = createTestDiagramStore();
  const created = store
    .getState()
    .addDiagram("Stream", "context", undefined, null, undefined, { kind: valueStreamKind.id });
  store.getState().openDiagram(created.id);
  const diagram = (): Diagram => store.getState().diagrams[created.id]!;
  const apply = (edit: KindEdit) => store.getState().applyKindEdit(edit, { history: false });
  const ctx = (selected: string[] = []) => kindCommandContextFor(diagram(), selected);
  const names = () => readValueStream(diagram()).chain.map((c) => c.name);
  const build = (text: string) => {
    const outcome = valueStreamKind.textCapture!.build(ctx(), text);
    if (!("edit" in outcome)) throw new Error(JSON.stringify(outcome));
    return apply(outcome.edit);
  };
  return { diagram, apply, ctx, names, build };
}

describe("durations", () => {
  it("reads minutes, hours, days (24 h) and weeks, with a comma or a dot", () => {
    expect(parseDuration("30m")).toBe(30);
    expect(parseDuration("45")).toBe(45);
    expect(parseDuration("2h")).toBe(120);
    expect(parseDuration("1,5h")).toBe(90);
    expect(parseDuration("1d")).toBe(1440);
    expect(parseDuration("1w")).toBe(10080);
    expect(parseDuration("soon")).toBeNull();
    expect(parseDuration("-2h")).toBeNull();
  });

  it("writes the two largest units", () => {
    expect(formatDuration(45)).toBe("45m");
    expect(formatDuration(120)).toBe("2h");
    expect(formatDuration(1680)).toBe("1d 4h");
    expect(formatDuration(0)).toBe("0m");
    expect(metricsLine({ ct: 120, wt: 1440, ca: 95 })).toBe("CT 2h · WT 1d · C&A 95%");
  });
});

describe("value-stream kind", () => {
  it("is registered and conforms whatever is drawn", () => {
    expect(getDiagramKind("value-stream")).toBe(valueStreamKind);
    const h = harness();
    expect(valueStreamKind.conforms(h.diagram(), kindContextFor(h.diagram()))).toEqual([]);
  });

  it("starts as supplier → two steps → customer, in the order of its connections", () => {
    const h = harness();
    h.apply(valueStreamKind.create!(kindContextFor(h.diagram())).edit);
    expect(h.names()).toEqual(["Supplier", "Step 1", "Step 2", "Customer"]);
    expect(totalsOf(readValueStream(h.diagram()))).toBeNull();
    expect(valueStreamKind.overlay!(h.diagram())).toBeNull();
    // Both steps are marked as unmeasured, quietly.
    expect(valueStreamKind.checks!(h.diagram()).map((m) => m.code)).toEqual([
      "noMetrics",
      "noMetrics",
    ]);
  });

  it("builds a stream from text, with measures, and adds the totals to the band", () => {
    const h = harness();
    h.build(
      [
        "# a small line",
        "Supplier: Steel Co",
        "Cut steel | CT 2h | WT 1d | C&A 95%",
        "Weld | CT 3h | WT 4h",
        "Customer: Retailer",
      ].join("\n"),
    );
    expect(h.names()).toEqual(["Steel Co", "Cut steel", "Weld", "Retailer"]);
    const reading = readValueStream(h.diagram());
    expect(metricsOf(reading.steps[0])).toEqual({ ct: 120, wt: 1440, ca: 95 });
    const totals = totalsOf(reading)!;
    // Lead: (2h + 1d) + (3h + 4h) = 1d 9h; value-added 5h; flow efficiency 5h / 33h.
    expect(totals).toMatchObject({ lead: 2 * 60 + 1440 + 180 + 240, valueAdded: 300, measured: 2 });
    expect(totals.efficiency).toBeCloseTo(15.2, 1);
    expect(totals.rolledCA).toBeNull();

    const band = valueStreamKind.overlay!(h.diagram())!;
    expect(band.segments[0].label).toContain("Lead time 1d 9h");
    expect(band.segments[0].label).toContain("Value-added 5h");
    const tags = valueStreamKind.checks!(h.diagram()).filter((m) => m.tag);
    expect(tags.map((m) => m.tag!.text)).toEqual(["CT 2h · WT 1d · C&A 95%", "CT 3h · WT 4h"]);
  });

  it("joins new steps before the existing customer, and the supplier stays first", () => {
    const h = harness();
    h.build("Supplier: S\nA | CT 1h\nCustomer: C");
    h.build("B | CT 2h\nC2 | WT 3h");
    expect(h.names()).toEqual(["S", "A", "B", "C2", "C"]);
    // No step was left dangling or doubled: four connections for five elements.
    expect(readValueStream(h.diagram()).connections).toHaveLength(4);
  });

  it("appends after the last step when the stream has no customer", () => {
    const h = harness();
    h.build("A | CT 1h");
    h.build("B | CT 1h");
    expect(h.names()).toEqual(["A", "B"]);
  });

  it("writes the stream back as the text it reads", () => {
    const h = harness();
    const source = [
      "Supplier: Steel Co",
      "Cut steel | CT 2h | WT 1d | C&A 95%",
      "Weld | CT 3h | WT 4h",
      "Customer: Retailer",
    ].join("\n");
    h.build(source);
    expect(valueStreamKind.textCapture!.serialize(h.diagram(), kindContextFor(h.diagram()))).toBe(
      source,
    );
  });

  it("reports an unknown field, a bad duration and a bad percentage, by line", () => {
    const h = harness();
    const outcome = valueStreamKind.textCapture!.build(
      h.ctx(),
      ["A | XT 2h", "B | CT soon", "C | C&A 140%", "D | WT 1d"].join("\n"),
    );
    expect("errors" in outcome).toBe(true);
    if (!("errors" in outcome)) return;
    expect(outcome.errors.map((e) => [e.line, (e.message as { key: string }).key])).toEqual([
      [1, "diagramKinds.valueStream.errors.unknownField"],
      [2, "diagramKinds.valueStream.errors.badDuration"],
      [3, "diagramKinds.valueStream.errors.badPercent"],
    ]);
  });

  it("edits a step's measures in the inspector: write, refuse, clear", () => {
    const h = harness();
    h.build("A | CT 1h");
    const step = readValueStream(h.diagram()).steps[0]!;
    const section = () => {
      const sections = valueStreamKind.inspector!.sections(h.ctx([step.id]), step.id)!;
      return sections[0] as {
        items: Array<{ id: string; label: string; commit: (t: string) => unknown }>;
      };
    };
    expect(section().items.map((i) => [i.id, i.label])).toEqual([
      ["ct", "1h"],
      ["wt", ""],
      ["ca", ""],
    ]);
    const write = (id: string, text: string) => {
      const outcome = section()
        .items.find((i) => i.id === id)!
        .commit(text) as { edit?: KindEdit };
      if (outcome.edit) h.apply(outcome.edit);
      return outcome;
    };
    write("wt", "1d");
    write("ca", "90%");
    expect(metricsOf(readValueStream(h.diagram()).steps[0])).toEqual({ ct: 60, wt: 1440, ca: 90 });
    expect(write("ct", "soon")).toEqual({
      refused: { key: "diagramKinds.valueStream.errors.badDuration" },
    });
    expect(write("ca", "120")).toEqual({
      refused: { key: "diagramKinds.valueStream.errors.badPercent" },
    });
    write("ct", "");
    expect(metricsOf(readValueStream(h.diagram()).steps[0])).toEqual({ wt: 1440, ca: 90 });
    // The tab applies to steps only.
    h.build("Customer: C");
    const party = readValueStream(h.diagram()).chain.find((c) => c.type === "person")!;
    expect(valueStreamKind.inspector!.sections(h.ctx([party.id]), party.id)).toBeNull();
  });

  it("rolls the percentages up only when every measured step has one", () => {
    const h = harness();
    h.build("A | CT 1h | C&A 90%\nB | CT 1h | C&A 50%");
    expect(totalsOf(readValueStream(h.diagram()))!.rolledCA).toBe(45);
  });

  it("arranges the stream left to right in the order of its connections", async () => {
    const h = harness();
    h.build("A | CT 1h\nB | CT 1h\nC | CT 1h");
    const { layouts } = await valueStreamKind.arrange!(h.diagram(), kindContextFor(h.diagram()), {
      measured: {},
      gaps: { layer: 96, node: 32 },
    });
    const reading = readValueStream(h.diagram());
    const xs = reading.chain.map((c) => layouts.find((l) => l.elementId === c.id)!.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(new Set(layouts.map((l) => l.y)).size).toBe(1);
  });

  it("inserts a step after the tail, and a customer then a supplier from the palette", () => {
    const h = harness();
    h.build("A | CT 1h");
    const step = valueStreamKind.insert!(h.ctx(), { type: "process-node", flowShape: "rectangle" });
    expect("edit" in step && step.edit.connect).toEqual([
      { source: readValueStream(h.diagram()).chain[0]!.id, target: "new" },
    ]);
    const customer = valueStreamKind.insert!(h.ctx(), { type: "person" });
    expect("edit" in customer && customer.edit.add?.[0]).toMatchObject({
      type: "person",
      name: "Customer",
    });
  });
});
