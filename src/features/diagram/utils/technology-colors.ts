import type { Connection } from "../model/connection.types";
import { technologyKey } from "./legend";

/**
 * Eight stroke colours, each at least 3:1 against the light and the dark canvas background, so an
 * edge stays visible whatever the theme. Assigned in order of first use; a ninth technology starts
 * over.
 */
export const TECHNOLOGY_PALETTE: readonly string[] = [
  "#3b82f6",
  "#0d9f6e",
  "#d97706",
  "#e11d48",
  "#8b5cf6",
  "#0891b2",
  "#ea580c",
  "#c026d3",
];

/** What "Colour by technology" would write: a colour per connection, and how many technologies. */
export interface TechnologyColorPlan {
  /** Connection id → colour, only for connections with a technology and no colour of their own. */
  assignments: Record<string, string>;
  /** Distinct technologies among those connections. */
  technologyCount: number;
  /** Palette colours no connection uses yet; more technologies than this and colours repeat. */
  freeColors: number;
}

/**
 * Gives each distinct technology (trimmed, case-insensitive) a colour from the palette, in the
 * order the connections list them, and assigns it to the connections that have none. A connection
 * already coloured, or with no technology, is left out. Palette colours some connection already
 * uses are skipped while others remain, so a new colour never looks like an existing one.
 */
export function planTechnologyColors(connections: readonly Connection[]): TechnologyColorPlan {
  const inUse = new Set(
    connections.map((c) => c.style?.color?.trim().toLowerCase()).filter(Boolean),
  );
  const free = TECHNOLOGY_PALETTE.filter((color) => !inUse.has(color.toLowerCase()));
  const order = [...free, ...TECHNOLOGY_PALETTE.filter((color) => !free.includes(color))];
  const colorByTechnology = new Map<string, string>();
  const assignments: Record<string, string> = {};
  for (const connection of connections) {
    if (connection.style?.color?.trim()) continue;
    const key = technologyKey(connection.technology);
    if (!key) continue;
    let color = colorByTechnology.get(key);
    if (!color) {
      color = order[colorByTechnology.size % order.length]!;
      colorByTechnology.set(key, color);
    }
    assignments[connection.id] = color;
  }
  return { assignments, technologyCount: colorByTechnology.size, freeColors: free.length };
}

/** Whether the plan uses a colour for more than one technology. */
export function technologyColorsRepeat(plan: TechnologyColorPlan): boolean {
  return plan.technologyCount > plan.freeColors;
}

/** One technology of the diagram, and how its connections are coloured today. */
export interface TechnologyColorRow {
  /** The technology as compared (`technologyKey`): what `setTechnologyColor` takes. */
  key: string;
  /** The first spelling met, for display. */
  label: string;
  /** Connections with this technology. */
  count: number;
  /**
   * Their colour: one shared colour, `null` when none has a colour, `"mixed"` when they differ
   * (some coloured, some not, or several colours).
   */
  color: string | null | "mixed";
}

/** Every technology the connections use, in order of first use, with its current colour. */
export function technologyColorRows(connections: readonly Connection[]): TechnologyColorRow[] {
  const rows = new Map<string, { label: string; count: number; colors: Set<string> }>();
  for (const connection of connections) {
    const key = technologyKey(connection.technology);
    if (!key) continue;
    let row = rows.get(key);
    if (!row) {
      row = { label: connection.technology!.trim(), count: 0, colors: new Set() };
      rows.set(key, row);
    }
    row.count += 1;
    row.colors.add(connection.style?.color?.trim().toLowerCase() ?? "");
  }
  return [...rows.entries()].map(([key, { label, count, colors }]) => {
    const [only] = colors;
    return {
      key,
      label,
      count,
      color: colors.size > 1 ? "mixed" : only ? only : null,
    };
  });
}

/** Whether a string is a colour the panel writes: `#rgb` or `#rrggbb`. */
export function isHexColor(value: string): boolean {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim());
}
