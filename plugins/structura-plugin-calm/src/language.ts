import type {
  ImportContext,
  ImportResult,
  LanguageText,
  LanguageContribution,
  PluginComponentInput,
} from "./types/plugin.types";
import { toCalm } from "./calm/export";
import { toGraph } from "./calm/import";
import { readCalm } from "./calm/read";
import { viewOf, type CalmView } from "./calm/view";
import { CALM_GUIDE } from "./guide";
import { hostLayout } from "./layout";
import { rememberImport } from "./remember";
import { text } from "./text";

/** English text of a problem, for the import's warnings. */
export const englishOf = (message: LanguageText): string => {
  if (!("text" in message)) return message.key;
  return typeof message.text === "string" ? message.text : (message.text.en ?? "");
};

/**
 * Cheap recognition: a CALM schema URL, or an object with `nodes` whose items carry `node-type`
 * (the `$schema` is optional in CALM). Never throws.
 */
export function looksLikeCalm(source: string): boolean {
  if (!source.trimStart().startsWith("{")) return false;
  if (/"\$schema"\s*:\s*"[^"]*calm\.finos\.org/.test(source)) return true;
  return (
    /"nodes"\s*:\s*\[/.test(source) &&
    /"node-type"\s*:/.test(source) &&
    /"unique-id"\s*:/.test(source)
  );
}

/**
 * A CALM architecture as an import, read through `view` (C4 Context / Container / Component, or
 * all of it). A view draws no flows: they name relationships the view may have lifted away.
 */
export async function importCalm(
  source: string,
  ctx: ImportContext,
  view: CalmView = { level: "all" },
): Promise<ImportResult & { scope?: string; scopes: ReturnType<typeof viewOf>["scopes"] }> {
  const full = readCalm(source);
  const viewed = viewOf(full, view);
  const read = viewed.read;
  const warnings = full.problems
    .filter((p) => p.severity !== "info")
    .map((p) => englishOf(p.message));
  // Text that is not a CALM object draws nothing and says why; anything readable is drawn, and
  // what could not be (an unknown node on a relationship) is left out and reported.
  if (!read.doc) {
    return {
      components: [],
      connections: [],
      warnings: full.problems.map((p) => englishOf(p.message)),
      scopes: viewed.scopes,
    };
  }
  const graph = toGraph(read, ctx.anchor);
  const host = hostLayout();
  let components: PluginComponentInput[] = graph.components;
  if (host && graph.components.length > 0) {
    const { boxes } = await host.place({
      graph: { components: graph.components, connections: graph.connections },
    });
    components = graph.components.map((component) => {
      const box = boxes[component.key];
      return box
        ? {
            ...component,
            // Boxes are relative to the parent; only the top level sits at the anchor.
            x: (component.parentKey ? 0 : ctx.anchor.x) + box.x,
            y: (component.parentKey ? 0 : ctx.anchor.y) + box.y,
            ...(component.type === "panel" ? { width: box.width, height: box.height } : {}),
          }
        : component;
    });
  }
  if (read.nodes.some((n) => n.controls || n.interfaces) || read.doc.controls) {
    warnings.push("Controls and interfaces are not drawn.");
  }
  return {
    components,
    connections: graph.connections,
    flows: graph.flows,
    warnings,
    ...(viewed.scope ? { scope: viewed.scope } : {}),
    scopes: viewed.scopes,
  };
}

/** The language's import: the whole architecture, remembered so the pane can show it as written. */
async function parseCalm(source: string, ctx: ImportContext): Promise<ImportResult> {
  const result = await importCalm(source, ctx);
  if (result.components.length > 0) {
    rememberImport(
      source,
      result.components.map((component) => component.name),
    );
  }
  return result;
}

export const calmLanguage: LanguageContribution = {
  id: "calm",
  label: text("CALM architecture", "Arquitetura CALM"),
  extensions: ["calm.json", "arch.json", "json"],
  mime: "application/json",
  detect: looksLikeCalm,
  validate: (source) => readCalm(source).problems,
  parse: parseCalm,
  serialize: toCalm,
  guide: CALM_GUIDE,
};
