import type {
  ImportContext,
  ImportResult,
  PluginConnectionInput,
} from "@/features/plugins/plugin.types";
import type { LanguageProblem } from "../language.types";
import { catalogServiceForIcon } from "./catalog";
import { boundaryTypeFromWord } from "./boundary-words";
import { libraryIconName, resolveLibraryIcon } from "./library-icon";
import { meaningfulLines } from "./header";
import { placeOnGrid, type ParsedElement } from "./place";
import { mermaidProblem } from "./problems";

/**
 * Mermaid `architecture-beta` (ADR-0015): groups become nested panels, services catalog
 * elements when their icon names one (`logos:aws-lambda`), junctions small junction steps, and
 * edges connections. Edge sides (`L/R/T/B`) are not kept: Structura's reading direction decides
 * which side an edge uses (ADR-0013).
 */

const ID = "([A-Za-z0-9_-]+)";
const DECLARATION = new RegExp(
  `^(group|service)\\s+${ID}\\s*(?:\\(([^)]*)\\))?\\s*(?:\\[([^\\]]*)\\])?(?:\\s+in\\s+${ID})?$`,
);
const JUNCTION = new RegExp(`^junction\\s+${ID}(?:\\s+in\\s+${ID})?$`);
const END = `${ID}(?:\\{group\\})?`;
const SIDE = "(?:\\s*:\\s*[LRTB])?";
const EDGE = new RegExp(`^${END}${SIDE}\\s*(<)?-{2,}(>)?\\s*(?:[LRTB]\\s*:\\s*)?${END}$`);
const IGNORED = /^(align|randomize|seed|idealEdgeLengthMultiplier|title|accTitle|accDescr)\b/;

/** What a built-in, catalog or library icon becomes; `warn` hears of an unknown library icon. */
function elementForIcon(
  icon: string | undefined,
  ctx: Pick<ImportContext, "resolveIcon">,
  warn: (warning: string) => void,
): Omit<ParsedElement, "key" | "name"> {
  const name = (icon ?? "").trim();
  const library = libraryIconName(name);
  if (library) {
    const { iconId, warning } = resolveLibraryIcon(library, ctx);
    if (warning) warn(warning);
    return iconId ? { type: "container", iconId } : { type: "container", technology: library };
  }
  const catalog = name ? catalogServiceForIcon(name) : null;
  if (catalog) return { type: catalog.type, serviceId: catalog.serviceId };
  switch (name.toLowerCase()) {
    case "":
    case "server":
      return { type: "container" };
    case "database":
    case "disk":
      return { type: "process-node", flowShape: "cylinder" };
    case "internet":
    case "cloud":
      return { type: "system" };
    default:
      // An icon pack Structura has no service for: keep the name where a reader sees it.
      return { type: "container", technology: name };
  }
}

/** A group: a panel, typed by its icon when the icon names a boundary type (ADR-0017). */
function groupElement(key: string, name: string, icon: string | undefined): ParsedElement {
  const boundaryType = boundaryTypeFromWord(icon);
  return { key, name, type: "panel", ...(boundaryType ? { boundaryType } : {}) };
}

export function readArchitecture(
  text: string,
  ctx: Pick<ImportContext, "anchor" | "resolveIcon">,
): { result: ImportResult; problems: LanguageProblem[] } {
  const problems: LanguageProblem[] = [];
  const warnings: string[] = [];
  const warn = (warning: string) => warnings.push(warning);
  const elements: ParsedElement[] = [];
  const connections: PluginConnectionInput[] = [];
  const pendingParents: Array<{ element: ParsedElement; parent: string; line: number }> = [];
  const pendingEdges: Array<{ source: string; target: string; line: number }> = [];

  for (const { line, text: content } of meaningfulLines(text).slice(1)) {
    if (IGNORED.test(content)) continue;
    const declaration = DECLARATION.exec(content);
    if (declaration) {
      const [, what, id, icon, title, parent] = declaration;
      const element: ParsedElement =
        what === "group"
          ? groupElement(id, title?.trim() || id, icon)
          : { key: id, name: title?.trim() || id, ...elementForIcon(icon, ctx, warn) };
      elements.push(element);
      if (parent) pendingParents.push({ element, parent, line });
      continue;
    }
    const junction = JUNCTION.exec(content);
    if (junction) {
      const element: ParsedElement = {
        key: junction[1],
        name: junction[1],
        type: "process-node",
        flowShape: "junction-or",
      };
      elements.push(element);
      if (junction[2]) pendingParents.push({ element, parent: junction[2], line });
      continue;
    }
    const edge = EDGE.exec(content);
    if (edge) {
      const [, left, arrowLeft, arrowRight, right] = edge;
      // An arrowhead only on the left side points at the left service: the data flows to it.
      const reversed = Boolean(arrowLeft) && !arrowRight;
      pendingEdges.push({
        source: reversed ? right : left,
        target: reversed ? left : right,
        line,
      });
      continue;
    }
    problems.push(mermaidProblem("MMD_ARCH_UNREAD_LINE", "error", { text: content }, line));
  }

  const panels = new Set(elements.filter((e) => e.type === "panel").map((e) => e.key));
  for (const { element, parent, line } of pendingParents) {
    if (panels.has(parent)) element.parentKey = parent;
    else problems.push(mermaidProblem("MMD_ARCH_UNKNOWN_PARENT", "warning", { parent }, line));
  }
  const known = new Set(elements.map((e) => e.key));
  for (const { source, target, line } of pendingEdges) {
    const missing = [source, target].find((end) => !known.has(end));
    if (missing) {
      problems.push(mermaidProblem("MMD_ARCH_UNKNOWN_END", "error", { id: missing }, line));
      continue;
    }
    connections.push({ source, target });
  }

  return {
    result: { components: placeOnGrid(elements, ctx.anchor), connections, warnings },
    problems,
  };
}
