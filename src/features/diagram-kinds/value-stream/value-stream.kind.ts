import i18n from "@/infrastructure/i18n";
import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type {
  DiagramKindDescriptor,
  KindArrangement,
  KindCommandContext,
  KindInspectorLabel,
  KindMarker,
  KindOverlay,
} from "../kind.types";
import {
  VALUE_STREAM_KIND_ID,
  formatDuration,
  isParty,
  isStep,
  metricsLine,
  metricsOf,
  metricsProps,
  parseDuration,
  readValueStream,
  totalsOf,
  type Metrics,
} from "./value-stream.model";
import { partyNode, rightOf, stepNode, valueStreamTextCapture } from "./value-stream.text";

const STEP_W = 200;
const STEP_H = 80;

/** The quiet checks: each measured step wears its measures; a step with none is marked. */
function valueStreamChecks(diagram: DiagramModel): KindMarker[] {
  const markers: KindMarker[] = [];
  for (const step of readValueStream(diagram).steps) {
    const metrics = metricsOf(step);
    const line = metricsLine(metrics);
    if (!line) {
      markers.push({
        code: "noMetrics",
        elementId: step.id,
        onConnection: false,
        message: { key: "diagramKinds.valueStream.checks.noMetrics" },
      });
      continue;
    }
    markers.push({
      code: "metrics",
      elementId: step.id,
      onConnection: false,
      message: { key: "diagramKinds.valueStream.checks.metrics" },
      tag: { text: line, title: line },
      marks: false,
    });
  }
  return markers;
}

/** The timeline's totals, as a band above the stream. */
function valueStreamOverlay(diagram: DiagramModel): KindOverlay | null {
  const reading = readValueStream(diagram);
  const totals = totalsOf(reading);
  if (!totals) return null;
  const boxes = reading.chain.flatMap((component) => {
    const layout = reading.layouts[component.id];
    return layout ? [layout] : [];
  });
  if (boxes.length === 0) return null;
  const from = Math.min(...boxes.map((box) => box.x));
  const to = Math.max(...boxes.map((box) => box.x + (box.width ?? STEP_W)));
  const top = Math.min(...boxes.map((box) => box.y));
  const label = i18n.t("diagramKinds.valueStream.totals", {
    lead: formatDuration(totals.lead),
    valueAdded: formatDuration(totals.valueAdded),
    efficiency: totals.efficiency === null ? "—" : `${totals.efficiency}%`,
  });
  return {
    axis: "x",
    at: top - 56,
    depth: 36,
    segments: [{ id: "totals", label, from, to }],
    separators: [],
  };
}

/** The stream left to right, in the order of its connections, centred on one line. */
async function arrangeValueStream(
  diagram: DiagramModel,
  _ctx: unknown,
  layout: { measured: Readonly<Record<string, { width: number; height: number }>> },
): Promise<KindArrangement> {
  const { chain } = readValueStream(diagram);
  const size = (id: string) => layout.measured[id] ?? { width: STEP_W, height: STEP_H };
  const tallest = Math.max(0, ...chain.map((c) => size(c.id).height));
  let x = 0;
  const layouts = chain.map((component) => {
    const { width, height } = size(component.id);
    const placed = { elementId: component.id, x, y: (tallest - height) / 2 };
    x += width + 100;
    return placed;
  });
  return { layouts };
}

const FIELDS = [
  { id: "ct", duration: true },
  { id: "wt", duration: true },
  { id: "ca", duration: false },
] as const;

/** The step's three measures as editable text; an empty text clears the measure. */
function metricLabels(ctx: KindCommandContext, id: string): KindInspectorLabel[] {
  const step = readValueStream(ctx.diagram).components[id];
  const current = metricsOf(step);
  return FIELDS.map(({ id: field, duration }) => ({
    id: field,
    title: { key: `diagramKinds.valueStream.fields.${field}` },
    placeholder: { key: `diagramKinds.valueStream.fields.${field}Placeholder` },
    label:
      current[field] === undefined
        ? ""
        : duration
          ? formatDuration(current[field]!)
          : `${current[field]}%`,
    commit: (text: string) => {
      const next: Metrics = { ...current };
      const trimmed = text.trim();
      if (!trimmed) delete next[field];
      else if (duration) {
        const minutes = parseDuration(trimmed);
        if (minutes === null)
          return { refused: { key: "diagramKinds.valueStream.errors.badDuration" } };
        next[field as "ct" | "wt"] = minutes;
      } else {
        const percent = Number(trimmed.replace("%", "").replace(",", "."));
        if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
          return { refused: { key: "diagramKinds.valueStream.errors.badPercent" } };
        }
        next.ca = percent;
      }
      return { edit: { update: [{ id, kindProps: metricsProps(next) }] }, select: id };
    },
  }));
}

/**
 * The value-stream kind (ADR-0014): lean value-stream mapping. Process steps in a line, a supplier
 * and a customer at the ends, each step's cycle time, wait time and percent complete and accurate
 * kept with it; the band above the stream adds them up to the lead time, the value-added time and
 * the flow efficiency.
 */
export const valueStreamKind: DiagramKindDescriptor = {
  id: VALUE_STREAM_KIND_ID,
  label: { key: "diagramKinds.valueStream.label" },
  description: { key: "diagramKinds.valueStream.description" },
  returnLabel: { key: "diagramKinds.valueStream.return" },
  creatable: true,
  elements: [
    {
      type: "process-node",
      flowShape: "rectangle",
      label: { key: "diagramKinds.valueStream.step" },
      primary: true,
    },
    {
      type: "process-node",
      flowShape: "cylinder",
      label: { key: "diagramKinds.valueStream.inventory" },
    },
    { type: "person", label: { key: "diagramKinds.valueStream.party" }, primary: true },
  ],
  interaction: {
    nodesDraggable: false,
    resizable: false,
    arrangeModeChoice: false,
    recordFlows: false,
    references: false,
  },
  create: (ctx) => ({
    edit: {
      add: [
        partyNode("supplier", ctx.t("diagramKinds.valueStream.starter.supplier"), 0),
        stepNode("step-1", ctx.t("diagramKinds.valueStream.starter.step1"), 300),
        stepNode("step-2", ctx.t("diagramKinds.valueStream.starter.step2"), 600),
        partyNode("customer", ctx.t("diagramKinds.valueStream.starter.customer"), 900),
      ],
      connect: [
        { source: "supplier", target: "step-1" },
        { source: "step-1", target: "step-2" },
        { source: "step-2", target: "customer" },
      ],
    },
    select: "step-1",
  }),
  // Steps, people and the connections between them are ordinary elements: any diagram comes back.
  conforms: () => [],
  arrange: arrangeValueStream,
  checks: valueStreamChecks,
  overlay: valueStreamOverlay,
  textCapture: valueStreamTextCapture,
  inspector: {
    tab: { key: "diagramKinds.valueStream.inspector.tab" },
    hiddenFields: [],
    sections: (ctx, id) => {
      const component = readValueStream(ctx.diagram).components[id];
      if (!isStep(component)) return null;
      return [
        {
          type: "labels",
          id: "metrics",
          label: { key: "diagramKinds.valueStream.inspector.metrics" },
          items: metricLabels(ctx, id),
        },
      ];
    },
  },
  insert: (ctx, element) => {
    const reading = readValueStream(ctx.diagram);
    const x = rightOf(ctx.diagram);
    const tail = reading.chain[reading.chain.length - 1];
    if (element.type === "person") {
      const hasCustomer = tail !== undefined && isParty(tail) && reading.chain.length > 1;
      const name = ctx.t(
        hasCustomer
          ? "diagramKinds.valueStream.starter.supplier"
          : "diagramKinds.valueStream.starter.customer",
      );
      const head = reading.chain[0];
      return hasCustomer && head && !isParty(head)
        ? {
            edit: {
              add: [partyNode("new", name, x)],
              connect: [{ source: "new", target: head.id }],
            },
            select: "new",
          }
        : {
            edit: {
              add: [partyNode("new", name, x)],
              ...(tail && !isParty(tail) ? { connect: [{ source: tail.id, target: "new" }] } : {}),
            },
            select: "new",
          };
    }
    const name = ctx.t("diagramKinds.valueStream.newStep", { n: reading.steps.length + 1 });
    const node = { ...stepNode("new", name, x), flowShape: element.flowShape ?? "rectangle" };
    return {
      edit: {
        add: [node],
        ...(tail && !isParty(tail) ? { connect: [{ source: tail.id, target: "new" }] } : {}),
      },
      select: "new",
    };
  },
};
