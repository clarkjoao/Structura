import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type {
  KindEdgeInput,
  KindEdit,
  KindNodeInput,
} from "@/features/diagram/model/kind-edit.types";
import type {
  KindCommandContext,
  KindContext,
  KindTextBuild,
  KindTextCapture,
  KindTextError,
} from "../kind.types";
import {
  isParty,
  metricsOf,
  metricsProps,
  parseDuration,
  formatDuration,
  readValueStream,
  type Metrics,
} from "./value-stream.model";

/**
 * The value stream as text, one line each, in the order of the stream:
 *
 *   Supplier: Steel Co
 *   Cut steel | CT 2h | WT 1d | C&A 95%
 *   Weld | CT 3h | WT 4h
 *   Customer: Retailer
 *
 * CT is the cycle time, WT the wait time before the step (m, h, d, w; d is 24 h), C&A the percent
 * complete and accurate. Steps join the end of the stream, before its customer.
 */

const PARTY = /^(supplier|fornecedor|customer|cliente)\s*:\s*(.+)$/i;
const STEP_W = 200;
const STEP_H = 80;
const GAP = 100;

export const stepNode = (
  key: string,
  name: string,
  x: number,
  metrics: Metrics = {},
): KindNodeInput => ({
  key,
  type: "process-node",
  flowShape: "rectangle",
  name,
  parent: null,
  ...(Object.keys(metrics).length > 0 ? { kindProps: metricsProps(metrics) } : {}),
  x,
  y: 0,
  width: STEP_W,
  height: STEP_H,
});

export const partyNode = (key: string, name: string, x: number): KindNodeInput => ({
  key,
  type: "person",
  name,
  parent: null,
  x,
  y: 0,
});

/** The right edge of the top-level elements, so new steps land after them. */
export function rightOf(diagram: DiagramModel): number {
  const reading = readValueStream(diagram);
  let right = -GAP;
  for (const component of reading.chain) {
    const layout = reading.layouts[component.id];
    if (layout) right = Math.max(right, layout.x + (layout.width ?? STEP_W));
  }
  return right + GAP;
}

/** `CT 2h | WT 1d | C&A 95%` → the measures, or what is wrong with a part. */
function readFields(parts: string[]): { metrics: Metrics } | { bad: string; field: string } {
  const metrics: Metrics = {};
  for (const part of parts) {
    const match = /^(ct|wt|c&a|ca)\s*[:=]?\s*(.+)$/i.exec(part);
    if (!match) return { bad: part, field: "unknownField" };
    const name = match[1]!.toLowerCase();
    if (name === "ct" || name === "wt") {
      const minutes = parseDuration(match[2]!);
      if (minutes === null) return { bad: part, field: "badDuration" };
      metrics[name] = minutes;
    } else {
      const percent = /^(\d+(?:[.,]\d+)?)\s*%?$/.exec(match[2]!.trim());
      const value = percent ? Number(percent[1]!.replace(",", ".")) : NaN;
      if (!Number.isFinite(value) || value > 100) return { bad: part, field: "badPercent" };
      metrics.ca = value;
    }
  }
  return { metrics };
}

function build(
  ctx: KindCommandContext,
  text: string,
): KindTextBuild | { errors: KindTextError[] } | { refused: { key: string } } {
  const errors: KindTextError[] = [];
  let supplier: string | undefined;
  let customer: string | undefined;
  const steps: Array<{ name: string; metrics: Metrics }> = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const content = raw.trim();
    if (!content || content.startsWith("#")) return;
    const party = PARTY.exec(content);
    if (party) {
      if (/^(supplier|fornecedor)$/i.test(party[1]!)) supplier = party[2]!.trim();
      else customer = party[2]!.trim();
      return;
    }
    const [name, ...fields] = content.split("|").map((part) => part.trim());
    if (!name) {
      errors.push({
        line: index + 1,
        message: { key: "diagramKinds.valueStream.errors.unreadLine" },
        values: { text: content },
      });
      return;
    }
    const read = readFields(fields.filter(Boolean));
    if ("bad" in read) {
      errors.push({
        line: index + 1,
        message: { key: `diagramKinds.valueStream.errors.${read.field}` },
        values: { text: read.bad },
      });
      return;
    }
    steps.push({ name, metrics: read.metrics });
  });
  if (errors.length > 0) return { errors };
  if (steps.length === 0 && !supplier && !customer) {
    return { refused: { key: "diagramKinds.valueStream.errors.nothingToAdd" } };
  }

  const reading = readValueStream(ctx.diagram);
  const start = rightOf(ctx.diagram);
  const add: KindNodeInput[] = [];
  const connect: KindEdgeInput[] = [];
  const reconnect: NonNullable<KindEdit["reconnect"]> = [];
  let x = start;
  const mids = steps.map((step, i) => {
    const key = `step-${i + 1}`;
    add.push(stepNode(key, step.name, x, step.metrics));
    x += STEP_W + GAP;
    return key;
  });
  for (let i = 0; i + 1 < mids.length; i += 1)
    connect.push({ source: mids[i]!, target: mids[i + 1]! });

  const head = reading.chain[0];
  const tail = reading.chain[reading.chain.length - 1];
  const supplierKey = supplier ? "supplier" : undefined;
  const customerKey = customer ? "customer" : undefined;
  if (supplier) add.push(partyNode("supplier", supplier, start - STEP_W - GAP));
  if (customer) add.push(partyNode("customer", customer, x));

  if (supplierKey) {
    const first = head && !isParty(head) ? head.id : (mids[0] ?? customerKey);
    if (first) connect.push({ source: supplierKey, target: first });
  }
  if (mids.length > 0) {
    if (tail && isParty(tail) && !customerKey) {
      // The existing customer stays last: the new steps go in before it.
      const previous = reading.chain[reading.chain.length - 2];
      const into = previous
        ? reading.connections.find((c) => c.sourceId === previous.id && c.targetId === tail.id)
        : undefined;
      if (into) reconnect.push({ id: into.id, target: mids[0]! });
      else if (previous) connect.push({ source: previous.id, target: mids[0]! });
      connect.push({ source: mids[mids.length - 1]!, target: tail.id });
    } else {
      if (tail && !isParty(tail)) connect.push({ source: tail.id, target: mids[0]! });
      if (customerKey) connect.push({ source: mids[mids.length - 1]!, target: customerKey });
    }
  } else if (customerKey) {
    const from = tail ?? (supplierKey ? undefined : undefined);
    if (from) connect.push({ source: from.id, target: customerKey });
    else if (supplierKey) connect.push({ source: supplierKey, target: customerKey });
  }

  return {
    edit: {
      add,
      ...(connect.length > 0 ? { connect } : {}),
      ...(reconnect.length > 0 ? { reconnect } : {}),
    },
    select: add[0]?.key,
    summary: { key: "diagramKinds.valueStream.summary" },
    summaryValues: { steps: steps.length },
    nodeCount: add.length,
  };
}

/** The stream written back in the same format. */
export function serializeValueStream(diagram: DiagramModel, _ctx: KindContext): string {
  const { chain } = readValueStream(diagram);
  const lines: string[] = [];
  chain.forEach((component, index) => {
    if (isParty(component)) {
      const role = index === chain.length - 1 && index > 0 ? "Customer" : "Supplier";
      lines.push(`${role}: ${component.name}`);
      return;
    }
    const metrics = metricsOf(component);
    lines.push(
      [
        component.name,
        metrics.ct !== undefined ? `CT ${formatDuration(metrics.ct)}` : "",
        metrics.wt !== undefined ? `WT ${formatDuration(metrics.wt)}` : "",
        metrics.ca !== undefined ? `C&A ${metrics.ca}%` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    );
  });
  return lines.join("\n");
}

export const valueStreamTextCapture: KindTextCapture = {
  build,
  serialize: serializeValueStream,
  syntax: { key: "diagramKinds.valueStream.syntax" },
  placeholder: { key: "diagramKinds.valueStream.placeholder" },
};
