import type {
  PluginComponentInput,
  PluginConnectionInput,
  PluginFlowShape,
  PluginTableColumn,
} from "@/features/plugins/plugin.types";
import { cloudServiceIdWrite } from "@/features/diagram/model/cloud-service-id";
import type { BoundaryType } from "@/features/diagram/model/boundary-type";

/**
 * A parsed element before placement: what the Mermaid readers for architecture-beta, C4 and
 * erDiagram produce, without coordinates.
 */
export interface ParsedElement {
  key: string;
  name: string;
  type: string;
  parentKey?: string;
  description?: string;
  technology?: string;
  /** Catalog service of a catalog category element (`lambda`). */
  serviceId?: string;
  flowShape?: PluginFlowShape;
  columns?: PluginTableColumn[];
  /** What a panel stands for (ADR-0017). */
  boundaryType?: BoundaryType;
  /** The domain a panel names itself (plugin API 1.28). */
  domain?: string;
  /** A library icon, as `ImportContext.resolveIcon` named it (ADR-0017). */
  iconId?: string;
}

const COLUMNS = 3;
const GAP = 40;
const PADDING = 40;
/** Room for a panel's title above its first row. */
const TITLE = 40;

/** Nominal sizes for the grid only; the canvas sizes leaves itself and re-lays them out. */
function leafSize(element: ParsedElement): { width: number; height: number } {
  if (element.type === "db-table") {
    return { width: 260, height: 48 + 28 * (element.columns?.length ?? 0) };
  }
  if (element.type === "process-node") {
    return element.flowShape === "junction-or" || element.flowShape === "junction-and"
      ? { width: 24, height: 24 }
      : { width: 160, height: 80 };
  }
  return { width: 240, height: 140 };
}

/**
 * Places parsed elements on a nested grid: children in rows of three inside their parent (whose
 * key they name), panels sized to hold them, positions relative to the parent as `parentKey`
 * expects. Deterministic, so the same text always lands the same way. A parent key that names
 * no panel of the batch leaves the element at the top level.
 */
export function placeOnGrid(
  elements: readonly ParsedElement[],
  anchor: { x: number; y: number },
): PluginComponentInput[] {
  const keys = new Set(elements.map((e) => e.key));
  const parentOf = (e: ParsedElement) =>
    e.parentKey && keys.has(e.parentKey) && e.parentKey !== e.key ? e.parentKey : undefined;
  const childrenOf = new Map<string | undefined, ParsedElement[]>();
  for (const element of elements) {
    const parent = parentOf(element);
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), element]);
  }

  const size = new Map<string, { width: number; height: number }>();
  const position = new Map<string, { x: number; y: number }>();
  const visiting = new Set<string>();

  /** Lays `children` out from (left, top); returns the box they fill. */
  const layoutChildren = (children: readonly ParsedElement[], left: number, top: number) => {
    let x = left;
    let y = top;
    let rowHeight = 0;
    let width = 0;
    children.forEach((child, index) => {
      if (index > 0 && index % COLUMNS === 0) {
        x = left;
        y += rowHeight + GAP;
        rowHeight = 0;
      }
      const box = measure(child);
      position.set(child.key, { x, y });
      x += box.width + GAP;
      rowHeight = Math.max(rowHeight, box.height);
      width = Math.max(width, x - GAP - left);
    });
    return { width, height: children.length > 0 ? y + rowHeight - top : 0 };
  };

  const measure = (element: ParsedElement): { width: number; height: number } => {
    const known = size.get(element.key);
    if (known) return known;
    const children = childrenOf.get(element.key) ?? [];
    if (children.length === 0 || visiting.has(element.key)) {
      const leaf = element.type === "panel" ? { width: 280, height: 160 } : leafSize(element);
      size.set(element.key, leaf);
      return leaf;
    }
    visiting.add(element.key);
    const inner = layoutChildren(children, PADDING, PADDING + TITLE);
    visiting.delete(element.key);
    const box = {
      width: Math.max(280, inner.width + 2 * PADDING),
      height: Math.max(160, inner.height + 2 * PADDING + TITLE),
    };
    size.set(element.key, box);
    return box;
  };

  layoutChildren(childrenOf.get(undefined) ?? [], anchor.x, anchor.y);

  return elements.map((element): PluginComponentInput => {
    const at = position.get(element.key) ?? anchor;
    const parentKey = parentOf(element);
    const isPanel = element.type === "panel";
    const box = size.get(element.key);
    return {
      key: element.key,
      name: element.name,
      type: element.type,
      ...(parentKey ? { parentKey } : {}),
      ...(element.description ? { description: element.description } : {}),
      ...(element.technology ? { technology: element.technology } : {}),
      ...cloudServiceIdWrite(element.serviceId),
      ...(element.flowShape ? { flowShape: element.flowShape } : {}),
      ...(element.columns ? { columns: element.columns } : {}),
      ...(element.boundaryType ? { boundaryType: element.boundaryType } : {}),
      ...(element.domain ? { domain: element.domain } : {}),
      ...(element.iconId ? { iconId: element.iconId } : {}),
      x: at.x,
      y: at.y,
      ...(isPanel && box ? { width: box.width, height: box.height } : {}),
    };
  });
}

/**
 * One connection per direction between two elements, as a diagram keeps them: a second relation
 * between the same pair joins its label to the first ("extends / contains"), so the two do not
 * draw on top of each other.
 */
export function mergeConnections(
  connections: readonly PluginConnectionInput[],
): PluginConnectionInput[] {
  const merged = new Map<string, PluginConnectionInput>();
  for (const connection of connections) {
    const id = `${connection.source}\u0000${connection.target}`;
    const existing = merged.get(id);
    if (!existing) {
      merged.set(id, { ...connection });
    } else if (connection.label && !existing.label?.split(" / ").includes(connection.label)) {
      existing.label = existing.label
        ? `${existing.label} / ${connection.label}`
        : connection.label;
    }
  }
  return [...merged.values()];
}
