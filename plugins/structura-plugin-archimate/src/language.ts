import type {
  ImportContext,
  ImportResult,
  LanguageContribution,
  LanguageText,
  PluginComponentInput,
} from "./types/plugin.types";
import { toExchange } from "./exchange/export";
import { toGraph, type DrawOptions } from "./exchange/import";
import { ARCHIMATE_NAMESPACE, readArchimate } from "./exchange/read";
import { ARCHIMATE_GUIDE } from "./guide";
import { hostLayout } from "./layout";
import { rememberImport } from "./remember";
import { text } from "./text";

/** English text of a problem, for the import's warnings. */
export const englishOf = (message: LanguageText): string => {
  if (!("text" in message)) return message.key;
  return typeof message.text === "string" ? message.text : (message.text.en ?? "");
};

/** Cheap recognition: an XML `model` in the ArchiMate namespace. Never throws. */
export function looksLikeArchimate(source: string): boolean {
  const head = source.slice(0, 4000);
  return /<(?:\w+:)?model\b/.test(head) && head.includes("opengroup.org/xsd/archimate");
}

/** An exchange file as an import, drawing `options` of it (the first view by default). */
export async function importArchimate(
  source: string,
  ctx: ImportContext,
  options: DrawOptions = {},
): Promise<ImportResult> {
  const read = readArchimate(source);
  const warnings = read.problems
    .filter((p) => p.severity !== "info")
    .map((p) => englishOf(p.message));
  if (!read.model) return { components: [], connections: [], warnings };
  const graph = toGraph(read, ctx.anchor, options);
  const notes = [...read.problems, ...graph.problems]
    .filter((p) => p.severity === "info")
    .map((p) => englishOf(p.message));
  const host = hostLayout();
  let components: PluginComponentInput[] = graph.components;
  if (host && graph.components.length > 0) {
    const { boxes } = await host.place({
      graph: { components: graph.components, connections: graph.connections },
    });
    components = graph.components.map((component) => {
      const box = boxes[component.key];
      return box ? { ...component, x: ctx.anchor.x + box.x, y: ctx.anchor.y + box.y } : component;
    });
  }
  rememberImport(
    source,
    components.map((component) => component.name),
  );
  return {
    components,
    connections: graph.connections,
    warnings: [...warnings, ...notes],
  };
}

const parseArchimate = (source: string, ctx: ImportContext) => importArchimate(source, ctx);

export const archimateLanguage: LanguageContribution = {
  id: "archimate",
  label: text("ArchiMate (exchange file)", "ArchiMate (arquivo de troca)"),
  extensions: ["xml", "archimate.xml"],
  mime: "application/xml",
  detect: looksLikeArchimate,
  validate: (source) => readArchimate(source).problems,
  parse: parseArchimate,
  serialize: toExchange,
  guide: ARCHIMATE_GUIDE,
};

export { ARCHIMATE_NAMESPACE };
