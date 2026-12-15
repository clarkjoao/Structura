import type { Component, PanelComponent } from "@/features/diagram/model/component.types";
import type { Connection } from "@/features/diagram/model/connection.types";
import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import { isPanelComponent } from "@/features/diagram/model/component.guards";
import { getCachedCanvasSnapshot } from "@/features/diagram/utils/snapshot-cache";

/**
 * How the context-map kind reads an ordinary diagram: a context is a bounded-context panel (or an
 * external system), a relationship is a connection between two contexts, and its label names the
 * DDD pattern. Nothing is stored beyond the elements, so a diagram edited freehand comes back.
 */

export const CONTEXT_MAP_KIND_ID = "context-map";

export const PATTERN_IDS = [
  "partnership",
  "shared-kernel",
  "customer-supplier",
  "conformist",
  "anti-corruption-layer",
  "open-host-service",
  "published-language",
  "separate-ways",
] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

export interface Pattern {
  id: PatternId;
  /** Upstream → downstream: the connection's direction means something. */
  directed: boolean;
  /** Names it is recognised by, in the languages the app speaks, and its usual abbreviation. */
  aliases: readonly string[];
}

export const PATTERNS: readonly Pattern[] = [
  { id: "partnership", directed: false, aliases: ["partnership", "parceria", "p"] },
  {
    id: "shared-kernel",
    directed: false,
    aliases: ["shared kernel", "nucleo compartilhado", "kernel compartilhado", "sk"],
  },
  {
    id: "customer-supplier",
    directed: true,
    aliases: ["customer supplier", "cliente fornecedor", "u d", "cs"],
  },
  { id: "conformist", directed: true, aliases: ["conformist", "conformista", "cf"] },
  {
    id: "anti-corruption-layer",
    directed: true,
    aliases: ["anti corruption layer", "camada anticorrupcao", "camada anti corrupcao", "acl"],
  },
  {
    id: "open-host-service",
    directed: true,
    aliases: ["open host service", "servico de host aberto", "servico aberto", "ohs"],
  },
  {
    id: "published-language",
    directed: true,
    aliases: ["published language", "linguagem publicada", "pl"],
  },
  {
    id: "separate-ways",
    directed: false,
    aliases: ["separate ways", "caminhos separados", "sw"],
  },
];

const normalize = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-/_.,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The pattern a label names, whatever the language, capitalisation or abbreviation. */
export function patternOf(label: string | undefined): Pattern | null {
  const wanted = normalize(label ?? "");
  if (!wanted) return null;
  return PATTERNS.find((pattern) => pattern.aliases.includes(wanted)) ?? null;
}

export const isContext = (component: Component | undefined): component is Component =>
  component !== undefined &&
  component.parentId === null &&
  ((isPanelComponent(component) && component.boundaryType === "bounded-context") ||
    component.type === "system");

export interface ContextRelation {
  connection: Connection;
  /** The context the connection leaves (upstream, for a directed pattern). */
  from: Component;
  to: Component;
  pattern: Pattern | null;
}

export interface ContextMapReading {
  contexts: Component[];
  relations: ContextRelation[];
  components: Record<string, Component>;
}

/** Reads the contexts and their relationships as the canvas shows them (Version applied). */
export function readContextMap(diagram: DiagramModel): ContextMapReading {
  const { components, connections } = getCachedCanvasSnapshot(diagram);
  const contexts = Object.values(components).filter(isContext);
  const ids = new Set(contexts.map((context) => context.id));
  const relations = Object.values(connections)
    .filter((connection) => ids.has(connection.sourceId) && ids.has(connection.targetId))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((connection) => ({
      connection,
      from: components[connection.sourceId]!,
      to: components[connection.targetId]!,
      pattern: patternOf(connection.label),
    }));
  return { contexts, relations, components };
}

/** A bounded context's domain, as the text writes it: its own, if it names one. */
export const domainOf = (component: Component): string | undefined =>
  isPanelComponent(component)
    ? (component as PanelComponent).domain?.trim() || undefined
    : undefined;
