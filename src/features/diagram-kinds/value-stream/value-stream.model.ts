import type { Component } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type { JsonObject } from "@/features/diagram/model/diagram-kind";
import { isProcessNodeComponent } from "@/features/diagram/model/component.guards";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils/snapshot-cache";

/**
 * How the value-stream kind reads an ordinary diagram: a left-to-right chain of process steps
 * (flowchart shapes), a supplier at one end and a customer at the other (people), the sequence
 * the connections between them. Each step carries its measures in its kind data: cycle time,
 * wait time (both in minutes) and the percentage complete and accurate.
 */

export const VALUE_STREAM_KIND_ID = "value-stream";

export interface Metrics {
  /** Cycle time: the minutes of work the step takes. */
  ct?: number;
  /** Wait time: the minutes work waits before it. */
  wt?: number;
  /** Percent of what leaves the step that is complete and accurate (0–100). */
  ca?: number;
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** The measures a step carries; anything that is not a number is not a measure. */
export function metricsOf(component: Pick<Component, "kindProps"> | undefined): Metrics {
  const props = component?.kindProps;
  if (!props) return {};
  return {
    ...(isNumber(props.ct) ? { ct: props.ct } : {}),
    ...(isNumber(props.wt) ? { wt: props.wt } : {}),
    ...(isNumber(props.ca) && props.ca <= 100 ? { ca: props.ca } : {}),
  };
}

/** The kind data for `metrics`, ready for a kind edit (keeps nothing that is not a measure). */
export function metricsProps(metrics: Metrics): JsonObject {
  return {
    ...(metrics.ct !== undefined ? { ct: metrics.ct } : {}),
    ...(metrics.wt !== undefined ? { wt: metrics.wt } : {}),
    ...(metrics.ca !== undefined ? { ca: metrics.ca } : {}),
  };
}

const UNIT_MINUTES = { m: 1, min: 1, h: 60, d: 24 * 60, w: 7 * 24 * 60 } as const;

/** `2h`, `30m`, `1.5d`, `45 min`, a bare number as minutes → minutes; null when it is not one. */
export function parseDuration(text: string): number | null {
  const match = /^(\d+(?:[.,]\d+)?)\s*(m|min|h|d|w)?$/i.exec(text.trim());
  if (!match) return null;
  const value = Number(match[1]!.replace(",", "."));
  const unit = (match[2]?.toLowerCase() ?? "m") as keyof typeof UNIT_MINUTES;
  return Math.round(value * UNIT_MINUTES[unit]);
}

/** Minutes as the two largest units that are not zero: `45m`, `2h`, `1d 4h`, `2w 1d`. */
export function formatDuration(minutes: number): string {
  if (minutes <= 0) return "0m";
  const parts: string[] = [];
  let rest = Math.round(minutes);
  for (const [unit, size] of [
    ["w", UNIT_MINUTES.w],
    ["d", UNIT_MINUTES.d],
    ["h", UNIT_MINUTES.h],
    ["m", 1],
  ] as const) {
    const count = Math.floor(rest / size);
    if (count > 0) parts.push(`${count}${unit}`);
    rest -= count * size;
    if (parts.length === 2) break;
  }
  return parts.join(" ");
}

/** `CT 2h · WT 1d · C&A 95%`, only what is measured. */
export function metricsLine(metrics: Metrics): string {
  return [
    metrics.ct !== undefined ? `CT ${formatDuration(metrics.ct)}` : "",
    metrics.wt !== undefined ? `WT ${formatDuration(metrics.wt)}` : "",
    metrics.ca !== undefined ? `C&A ${metrics.ca}%` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export const isStep = (component: Component | undefined): boolean =>
  component !== undefined && component.parentId === null && isProcessNodeComponent(component);

export const isParty = (component: Component | undefined): boolean =>
  component !== undefined && component.parentId === null && component.type === "person";

export interface ValueStreamReading {
  /** Steps and parties in the order of the stream: from what nothing feeds, along the connections. */
  chain: Component[];
  steps: Component[];
  connections: Connection[];
  components: Record<string, Component>;
  layouts: ReturnType<typeof getCachedCanvasSnapshot>["nodeLayouts"];
}

export interface Totals {
  /** Minutes from the first wait to the last cycle. */
  lead: number;
  /** Minutes of work only. */
  valueAdded: number;
  /** Value-added over lead, 0–100; null when nothing waits or works. */
  efficiency: number | null;
  /** The product of the steps' percentages complete and accurate, when every measured step has one. */
  rolledCA: number | null;
  measured: number;
}

/** Reads the stream as the canvas shows it (Version applied). */
export function readValueStream(diagram: DiagramModel): ValueStreamReading {
  const { components, connections, nodeLayouts } = getCachedCanvasSnapshot(diagram);
  const nodes = Object.values(components).filter((c) => isStep(c) || isParty(c));
  const ids = new Set(nodes.map((n) => n.id));
  const among = Object.values(connections)
    .filter((c) => ids.has(c.sourceId) && ids.has(c.targetId))
    .sort((a, b) => a.id.localeCompare(b.id));
  const outgoing = new Map<string, string[]>();
  const fed = new Set<string>();
  for (const connection of among) {
    outgoing.set(connection.sourceId, [
      ...(outgoing.get(connection.sourceId) ?? []),
      connection.targetId,
    ]);
    fed.add(connection.targetId);
  }
  const x = (id: string) => nodeLayouts[id]?.x ?? 0;
  const byPosition = [...nodes].sort((a, b) => x(a.id) - x(b.id) || a.id.localeCompare(b.id));
  const chain: Component[] = [];
  const seen = new Set<string>();
  const visit = (start: Component) => {
    for (let at: Component | undefined = start; at && !seen.has(at.id);) {
      seen.add(at.id);
      chain.push(at);
      const next: string | undefined = outgoing.get(at.id)?.find((id) => !seen.has(id));
      at = next ? components[next] : undefined;
    }
  };
  for (const node of byPosition.filter((n) => !fed.has(n.id))) visit(node);
  for (const node of byPosition) visit(node);
  return {
    chain,
    steps: chain.filter((c) => isStep(c)),
    connections: among,
    components,
    layouts: nodeLayouts,
  };
}

/** The lead time, the value-added time and the flow efficiency of the steps that carry measures. */
export function totalsOf(reading: ValueStreamReading): Totals | null {
  let lead = 0;
  let valueAdded = 0;
  let measured = 0;
  let rolled = 1;
  let everyHasCA = true;
  for (const step of reading.steps) {
    const metrics = metricsOf(step);
    if (metrics.ct === undefined && metrics.wt === undefined && metrics.ca === undefined) continue;
    measured += 1;
    lead += (metrics.ct ?? 0) + (metrics.wt ?? 0);
    valueAdded += metrics.ct ?? 0;
    if (metrics.ca === undefined) everyHasCA = false;
    else rolled *= metrics.ca / 100;
  }
  if (measured === 0) return null;
  return {
    lead,
    valueAdded,
    efficiency: lead > 0 ? Math.round((valueAdded / lead) * 1000) / 10 : null,
    rolledCA: everyHasCA ? Math.round(rolled * 1000) / 10 : null,
    measured,
  };
}
