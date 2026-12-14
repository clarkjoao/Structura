import i18n from "@/infrastructure/i18n";
import type {
  ImportContext,
  ImportResult,
  PluginConnectionInput,
  PluginFlowInput,
} from "@/features/plugins/plugin.types";
import type { LanguageProblem } from "../language.types";
import { meaningfulLines, readMermaidHeader } from "./header";
import { placeOnGrid, type ParsedElement } from "./place";
import { mermaidProblem } from "./problems";
import { boundaryTypeFromWord, isDomainWord } from "./boundary-words";
import { libraryIconName, resolveLibraryIcon } from "./library-icon";
import { catalogServiceForIcon, catalogServiceForTechnology, type CatalogMatch } from "./catalog";

/**
 * Mermaid C4 (`C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment`), ADR-0015:
 * C4 elements as Structura's C4 types, boundaries and deployment nodes as nested panels, `Rel`s
 * as connections with their technology. A `C4Dynamic` diagram also becomes one flow over its
 * relationships, in statement order. Styling and layout calls are ignored.
 */

const CALL = /^([A-Za-z_]+)\s*\((.*)\)\s*(\{)?\s*$/;
const IGNORED =
  /^(title|UpdateElementStyle|UpdateRelStyle|UpdateLayoutConfig|UpdateBoundaryStyle|AddElementTag|AddRelTag|AddBoundaryTag|LAYOUT_|SHOW_LEGEND|HIDE_STEREOTYPE|accTitle|accDescr)\b/;

/** `a, "b, c", $tags="x"` → `["a", "b, c"]`: positional arguments, quotes removed. */
function argumentsOf(list: string): string[] {
  const args: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of list) {
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (char === "," && !quoted) {
      args.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim() || args.length > 0) args.push(current.trim());
  return args.filter((arg) => !arg.startsWith("$"));
}

/** `$sprite="logos:aws-lambda"` → `logos:aws-lambda`. */
function spriteOf(list: string): string | undefined {
  return /\$sprite\s*=\s*"([^"]*)"/.exec(list)?.[1]?.trim() || undefined;
}

/**
 * The catalog service a C4 element is drawn as (ADR-0017): its sprite, then its technology. A
 * person stays a person: a catalog service is a system's part, never a human.
 */
function catalogFor(
  type: ElementRule["type"],
  sprite: string | undefined,
  technology: string | undefined,
): CatalogMatch | null {
  if (type === "person") return null;
  return (
    (sprite ? catalogServiceForIcon(sprite) : null) ??
    (technology ? catalogServiceForTechnology(technology) : null)
  );
}

const C4_TYPES = {
  Person: "person",
  System: "system",
  Container: "container",
  Component: "component",
} as const;

type C4Base = keyof typeof C4_TYPES;
const isC4Base = (value: string): value is C4Base =>
  Object.prototype.hasOwnProperty.call(C4_TYPES, value);

interface ElementRule {
  type: (typeof C4_TYPES)[C4Base];
  /** Whether the third argument is the technology (containers and components). */
  hasTechnology: boolean;
  /** `external`, `database`, `queue`: what the variant adds, written into the description. */
  variants: string[];
}

function elementRule(name: string): ElementRule | null {
  const match = /^(Person|System|Container|Component)(Db|Queue)?(_Ext)?$/.exec(name);
  if (!match || !isC4Base(match[1])) return null;
  const type = C4_TYPES[match[1]];
  const variants = [
    ...(match[3] ? ["external"] : []),
    ...(match[2] === "Db" ? ["database"] : []),
    ...(match[2] === "Queue" ? ["queue"] : []),
  ];
  return { type, hasTechnology: type === "container" || type === "component", variants };
}

const BOUNDARIES = new Set([
  "Boundary",
  "Enterprise_Boundary",
  "System_Boundary",
  "Container_Boundary",
  "Deployment_Node",
  "Node",
  "Node_L",
  "Node_R",
]);
/** C4 boundaries that always stand for a system (ADR-0017). */
const SYSTEM_BOUNDARIES = new Set(["Enterprise_Boundary", "System_Boundary"]);

const RELATIONS =
  /^(Rel|BiRel|Rel_U|Rel_Up|Rel_D|Rel_Down|Rel_L|Rel_Left|Rel_R|Rel_Right|Rel_Back|RelIndex)$/;

function describe(
  variants: readonly string[],
  description: string | undefined,
): string | undefined {
  const tag = variants.map((v) => `[${i18n.t(`languages.mermaid.c4.${v}`)}]`).join(" ");
  const text = [tag, description ?? ""].filter(Boolean).join(" ");
  return text || undefined;
}

export function readC4(
  text: string,
  ctx: Pick<ImportContext, "anchor" | "resolveIcon">,
): { result: ImportResult; problems: LanguageProblem[] } {
  const problems: LanguageProblem[] = [];
  const warnings: string[] = [];
  const elements: ParsedElement[] = [];
  const relations: Array<PluginConnectionInput & { line: number }> = [];
  // What the open braces hold: a panel (a key) or a domain (a name, no panel). A domain adds no
  // level to the diagram; it is a field of the panels inside it.
  const stack: Array<{ key?: string; domain?: string }> = [];
  const nearestKey = () => [...stack].reverse().find((entry) => entry.key)?.key;
  const nearestDomain = () => [...stack].reverse().find((entry) => entry.domain)?.domain;

  const lines = meaningfulLines(text);
  for (const { line, text: content } of lines.slice(1)) {
    if (content === "}") {
      stack.pop();
      continue;
    }
    // A boundary's brace on a line of its own.
    if (content === "{") continue;
    if (IGNORED.test(content)) continue;
    const call = CALL.exec(content);
    if (!call) {
      problems.push(mermaidProblem("MMD_C4_UNREAD_LINE", "error", { text: content }, line));
      continue;
    }
    const [, name, rawArgs] = call;
    const args = argumentsOf(rawArgs);
    const parentKey = nearestKey();

    if (BOUNDARIES.has(name)) {
      const [alias, label, kind, description] = args;
      if (!alias) {
        problems.push(mermaidProblem("MMD_C4_UNREAD_LINE", "error", { text: content }, line));
        continue;
      }
      // `Boundary(alias, "Sales", "domain")`: a domain, not a panel. Its contexts name it.
      if (name === "Boundary" && isDomainWord(kind)) {
        stack.push({ domain: (label || alias).trim() });
        continue;
      }
      // `Boundary(alias, label, type)`: a type Structura knows sets the panel's meaning; any
      // other word stays in the description, where a reader still sees it.
      const typed =
        name === "Boundary"
          ? boundaryTypeFromWord(kind)
          : SYSTEM_BOUNDARIES.has(name)
            ? "system"
            : undefined;
      const words = [name === "Boundary" && typed ? undefined : kind, description];
      const text = words.filter(Boolean).join(" — ");
      const domain = nearestDomain();
      elements.push({
        key: alias,
        name: label || alias,
        type: "panel",
        ...(parentKey ? { parentKey } : {}),
        ...(typed ? { boundaryType: typed } : {}),
        ...(domain ? { domain } : {}),
        ...(text ? { description: text } : {}),
      });
      stack.push({ key: alias });
      continue;
    }

    const rule = elementRule(name);
    if (rule) {
      const [alias, label, third, fourth] = args;
      if (!alias) {
        problems.push(mermaidProblem("MMD_C4_UNREAD_LINE", "error", { text: content }, line));
        continue;
      }
      const technology = rule.hasTechnology ? third : undefined;
      const description = describe(rule.variants, rule.hasTechnology ? fourth : third);
      const sprite = spriteOf(rawArgs);
      // `$sprite="icon:<name>"`: the element keeps its C4 type and wears the library icon.
      const library = libraryIconName(sprite);
      const icon = library ? resolveLibraryIcon(library, ctx) : {};
      if (icon.warning) warnings.push(icon.warning);
      const catalog = library ? null : catalogFor(rule.type, sprite, technology);
      if (catalog) {
        problems.push(
          mermaidProblem(
            "MMD_C4_CATALOG_SERVICE",
            "info",
            { name: label || alias, service: catalog.serviceId },
            line,
          ),
        );
      }
      elements.push({
        key: alias,
        name: label || alias,
        ...(catalog ? { type: catalog.type, serviceId: catalog.serviceId } : { type: rule.type }),
        ...(parentKey ? { parentKey } : {}),
        ...(icon.iconId ? { iconId: icon.iconId } : {}),
        ...(technology ? { technology } : {}),
        ...(description ? { description } : {}),
      });
      continue;
    }

    if (RELATIONS.test(name)) {
      const [from, to, label, technology] = name === "RelIndex" ? args.slice(1) : args;
      if (!from || !to) {
        problems.push(mermaidProblem("MMD_C4_UNREAD_LINE", "error", { text: content }, line));
        continue;
      }
      const back = name === "Rel_Back";
      relations.push({
        key: `rel-${relations.length + 1}`,
        source: back ? to : from,
        target: back ? from : to,
        ...(label ? { label } : {}),
        ...(technology ? { technology } : {}),
        line,
      });
      continue;
    }

    problems.push(mermaidProblem("MMD_C4_UNREAD_LINE", "error", { text: content }, line));
  }
  if (stack.length > 0) {
    problems.push(
      mermaidProblem("MMD_C4_UNCLOSED_BOUNDARY", "warning", {
        id: stack[stack.length - 1].key ?? stack[stack.length - 1].domain ?? "",
      }),
    );
  }

  const known = new Set(elements.map((e) => e.key));
  const connections: PluginConnectionInput[] = [];
  for (const { line, ...relation } of relations) {
    const missing = [relation.source, relation.target].find((end) => !known.has(end));
    if (missing) {
      problems.push(mermaidProblem("MMD_C4_UNKNOWN_END", "error", { id: missing }, line));
      continue;
    }
    connections.push(relation);
  }

  const flows: PluginFlowInput[] =
    readMermaidHeader(text) === "C4Dynamic" && connections.length > 0
      ? [
          {
            name:
              /^\s*title\s+(.+)$/m.exec(text)?.[1]?.trim() ||
              i18n.t("languages.mermaid.c4.dynamicFlowName"),
            steps: connections.map((connection, index) => ({
              key: `step-${index + 1}`,
              ...(connection.label ? { title: connection.label } : {}),
              connectionKey: connection.key,
              ...(index + 1 < connections.length ? { next: `step-${index + 2}` } : {}),
            })),
          },
        ]
      : [];

  return {
    result: {
      components: placeOnGrid(elements, ctx.anchor),
      connections,
      warnings,
      ...(flows.length > 0 ? { flows } : {}),
    },
    problems,
  };
}
