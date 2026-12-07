import type { BoundaryType } from "../model/boundary-type";
import { resolveBoundaryAppearance } from "../model/boundary";
import { isPanelComponent } from "../model/component.guards";
import type { Component } from "../model/component.types";
import {
  getEffectiveConnectionStyle,
  resolveConnectionSemantics,
} from "../model/connection-defaults";
import type { Connection, ConnectionInteraction, ConnectionKind } from "../model/connection.types";
import type { LegendOverride } from "../model/diagram.types";
import { StrokeStyle, type EdgeMarker } from "../enums";
import { withPodLinkStyle } from "./k8s-pod";

/** How an edge is drawn, as far as a reader can tell two edges apart by sight. */
export interface EdgeSample {
  /** Absent: the theme's default stroke. */
  color?: string;
  strokeStyle: StrokeStyle;
  strokeWidth: number;
  animated: boolean;
  markerStart: EdgeMarker;
  markerEnd: EdgeMarker;
}

/** One way the diagram draws its connections, and what those connections are. */
export interface LegendCommunicationEntry {
  /** The edge signature (`edgeSignature`): the key of the author's overrides. */
  key: string;
  sample: EdgeSample;
  /** Shown connections drawn this way. */
  count: number;
  kinds: ConnectionKind[];
  /** Display spellings, deduplicated trimmed and case-insensitively, in order of first use. */
  technologies: string[];
  interactions: ConnectionInteraction[];
}

/**
 * What a diagram's legend says: only what the diagram uses. Nothing to keep by hand — add a
 * Network boundary and it appears, recolour the last Kafka edge and its entry goes.
 */
export interface LegendModel {
  /** Boundary types in use, each with the outline it is drawn with. */
  boundaryTypes: Array<{ type: BoundaryType; borderStyle: "solid" | "dashed" | "dotted" }>;
  /** Domains that colour a boundary, with the colour. */
  domains: Array<{ name: string; color: string }>;
  /** One entry per edge signature in use, the most used first. */
  communication: LegendCommunicationEntry[];
}

const TYPE_ORDER: readonly BoundaryType[] = ["quantum", "system", "network"];

export function isLegendEmpty(legend: LegendModel): boolean {
  return (
    legend.boundaryTypes.length === 0 &&
    legend.domains.length === 0 &&
    legend.communication.length === 0
  );
}

/** How the edge of `connection` is drawn: the same two steps `buildEdge` takes. */
export function edgeSample(
  connection: Connection,
  components: Readonly<Record<string, Component>>,
): EdgeSample {
  const drawn = withPodLinkStyle(connection, components);
  const effective = getEffectiveConnectionStyle(drawn);
  const color = drawn.style?.color?.trim();
  return {
    ...(color ? { color } : {}),
    strokeStyle: effective.strokeStyle ?? StrokeStyle.Solid,
    strokeWidth: effective.strokeWidth,
    animated: effective.animated,
    markerStart: effective.markerStart,
    markerEnd: effective.markerEnd,
  };
}

function sampleKey(sample: EdgeSample): string {
  return [
    sample.color?.toLowerCase() ?? "default",
    sample.strokeStyle,
    sample.strokeWidth,
    sample.animated ? "animated" : "still",
    sample.markerStart,
    sample.markerEnd,
  ].join("|");
}

/**
 * The signature of a connection's edge: equal for two edges exactly when a reader cannot tell
 * them apart by their stroke. Transient overlays (selection, playback, compare) are not part of it.
 */
export function edgeSignature(
  connection: Connection,
  components: Readonly<Record<string, Component>>,
): string {
  return sampleKey(edgeSample(connection, components));
}

/** A technology as it is compared: trimmed, case-insensitive. Empty when there is none. */
export function technologyKey(technology: string | undefined): string {
  return technology?.trim().toLowerCase() ?? "";
}

function communicationOf(
  connections: readonly Connection[],
  components: Readonly<Record<string, Component>>,
): LegendCommunicationEntry[] {
  const byKey = new Map<
    string,
    {
      entry: LegendCommunicationEntry;
      kinds: Set<ConnectionKind>;
      technologies: Map<string, string>;
      interactions: Set<ConnectionInteraction>;
    }
  >();
  for (const connection of connections) {
    const sample = edgeSample(connection, components);
    const key = sampleKey(sample);
    let group = byKey.get(key);
    if (!group) {
      group = {
        entry: { key, sample, count: 0, kinds: [], technologies: [], interactions: [] },
        kinds: new Set(),
        technologies: new Map(),
        interactions: new Set(),
      };
      byKey.set(key, group);
    }
    group.entry.count += 1;
    const semantics = resolveConnectionSemantics(connection);
    if (semantics.kind) group.kinds.add(semantics.kind);
    group.interactions.add(semantics.interaction);
    const techKey = technologyKey(connection.technology);
    if (techKey && !group.technologies.has(techKey)) {
      group.technologies.set(techKey, connection.technology?.trim() ?? techKey);
    }
  }
  return [...byKey.values()]
    .map(({ entry, kinds, technologies, interactions }) => ({
      ...entry,
      kinds: [...kinds],
      technologies: [...technologies.values()],
      interactions: (["sync", "async"] as const).filter((i) => interactions.has(i)),
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/**
 * The legend of what is shown. `components` are the scene-resolved ones (ancestry is read through
 * them); `shownIds` and `connections` are what is actually drawn.
 */
export function buildLegend(
  components: Readonly<Record<string, Component>>,
  shownIds: ReadonlySet<string>,
  connections: readonly Connection[],
): LegendModel {
  const types = new Map<BoundaryType, "solid" | "dashed" | "dotted">();
  const domains = new Map<string, { name: string; color: string }>();
  for (const component of Object.values(components)) {
    if (!shownIds.has(component.id) || !isPanelComponent(component)) continue;
    const appearance = resolveBoundaryAppearance(component, components);
    if (!appearance || !component.boundaryType) continue;
    if (!types.has(component.boundaryType))
      types.set(component.boundaryType, appearance.borderStyle);
    if (appearance.colorSource === "domain") {
      const parent = component.parentId ? components[component.parentId] : undefined;
      const name = parent?.name.trim();
      if (name && !domains.has(name.toLowerCase())) {
        domains.set(name.toLowerCase(), { name, color: appearance.color });
      }
    }
  }
  return {
    boundaryTypes: TYPE_ORDER.filter((type) => types.has(type)).map((type) => ({
      type,
      borderStyle: types.get(type) ?? "solid",
    })),
    domains: [...domains.values()].sort((a, b) => a.name.localeCompare(b.name)),
    communication: communicationOf(connections, components),
  };
}

/** The legend split by the author's overrides: what is shown, and what they hid. */
export interface LegendWithOverrides {
  /** The legend as readers see it: hidden entries left out. */
  visible: LegendModel;
  /** Entries the author hid, still listed in the diagram panel. */
  hidden: LegendCommunicationEntry[];
}

export function applyLegendOverrides(
  legend: LegendModel,
  overrides: Readonly<Record<string, LegendOverride>> | undefined,
): LegendWithOverrides {
  if (!overrides) return { visible: legend, hidden: [] };
  const hidden = legend.communication.filter((entry) => overrides[entry.key]?.hidden === true);
  if (hidden.length === 0) return { visible: legend, hidden };
  return {
    visible: {
      ...legend,
      communication: legend.communication.filter((entry) => overrides[entry.key]?.hidden !== true),
    },
    hidden,
  };
}

/** How many names a generated entry name lists before it says "+N". */
const NAMED_MAX = 2;

function capped(values: readonly string[]): string {
  const shown = values.slice(0, NAMED_MAX).join(", ");
  const rest = values.length - NAMED_MAX;
  return rest > 0 ? `${shown} +${rest}` : shown;
}

/** The translations a generated entry name needs. */
export interface LegendNameLabels {
  kind: (kind: ConnectionKind) => string;
  interaction: (interaction: ConnectionInteraction) => string;
}

/**
 * The name of an entry: the author's own, else its kinds and technologies ("Event · Kafka"),
 * else its interaction ("Asynchronous"). The connections' labels are never part of it.
 */
export function legendEntryName(
  entry: LegendCommunicationEntry,
  override: LegendOverride | undefined,
  labels: LegendNameLabels,
): string {
  const own = override?.label?.trim();
  if (own) return own;
  const parts = [
    capped(entry.kinds.map((kind) => labels.kind(kind))),
    capped(entry.technologies),
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(" · ");
  return entry.interactions.map((interaction) => labels.interaction(interaction)).join(" / ");
}
