import i18n from "@/infrastructure/i18n";
import type {
  ImportContext,
  ImportResult,
  PluginConnectionInput,
} from "@/features/plugins/plugin.types";
import type { LanguageProblem } from "../language.types";
import { meaningfulLines } from "./header";
import { mergeConnections, placeOnGrid, type ParsedElement } from "./place";
import { mermaidProblem } from "./problems";

/**
 * Mermaid `classDiagram` (ADR-0015): a class, an interface or an enum as a container (the C4 component's icon is a database) whose
 * description lists its members and whose technology is its stereotype (a container: the C4
 * component's icon is a database); a namespace as a panel;
 * a relationship as a connection from the class that holds, extends, implements or depends on to
 * the other, labelled with that and with the label and cardinalities written on it. Notes,
 * styling and links are ignored.
 */

/** A class id: words, dots, generics (`List~T~`), or a backtick-quoted name. */
const ID = String.raw`(?:` + "`[^`]+`" + String.raw`|\w+(?:~[^~\s]*~)?)`;
const ARROWS = [
  "<|--",
  "--|>",
  "<|..",
  "..|>",
  "*--",
  "--*",
  "o--",
  "--o",
  "<--",
  "-->",
  "<..",
  "..>",
  "--",
  "..",
] as const;
type Arrow = (typeof ARROWS)[number];
const ARROW_PATTERN = ARROWS.map((arrow) => arrow.replace(/[|*.]/g, (c) => `\\${c}`)).join("|");
const RELATION = new RegExp(
  String.raw`^(${ID})\s*(?:"([^"]*)"\s*)?(${ARROW_PATTERN})\s*(?:"([^"]*)"\s*)?(${ID})(?:\s*:\s*(.*))?$`,
);
const CLASS_OPEN = new RegExp(
  String.raw`^class\s+(${ID})(?:\s*\["([^"]*)"\])?(?::::\w+)?\s*(\{)?\s*$`,
);
const NAMESPACE_OPEN = /^namespace\s+([\w.-]+)\s*\{$/;
const MEMBER = new RegExp(String.raw`^(${ID})\s*:\s*(.+)$`);
const ANNOTATION = new RegExp(String.raw`^<<\s*([^>]+?)\s*>>\s*(${ID})?$`);
const IGNORED =
  /^(direction|classDef|cssClass|style|click|link|callback|title|accTitle|accDescr)\b/;
const NOTE = /^note\b/i;

/** How each arrow reads, as (which end holds the relation, the word it gets). */
const KIND: Record<
  Arrow,
  { reversed: boolean; word?: "extends" | "implements" | "composes" | "aggregates" | "dependsOn" }
> = {
  "<|--": { reversed: true, word: "extends" },
  "--|>": { reversed: false, word: "extends" },
  "<|..": { reversed: true, word: "implements" },
  "..|>": { reversed: false, word: "implements" },
  "*--": { reversed: false, word: "composes" },
  "--*": { reversed: true, word: "composes" },
  "o--": { reversed: false, word: "aggregates" },
  "--o": { reversed: true, word: "aggregates" },
  "<--": { reversed: true },
  "-->": { reversed: false },
  "<..": { reversed: true, word: "dependsOn" },
  "..>": { reversed: false, word: "dependsOn" },
  "--": { reversed: false },
  "..": { reversed: false },
};

/** `List~T~` → `List<T>`; a backtick-quoted name loses its quotes. */
function nameOf(id: string): string {
  return id.replace(/^`(.*)`$/, "$1").replace(/~([^~\s]*)~/, "<$1>");
}

/** The key is the id as written, without generics: `List~T~` and `List` are one class. */
function keyOf(id: string): string {
  return id
    .replace(/^`(.*)`$/, "$1")
    .replace(/~[^~\s]*~/, "")
    .trim();
}

export function readClass(
  text: string,
  ctx: Pick<ImportContext, "anchor">,
): { result: ImportResult; problems: LanguageProblem[] } {
  const problems: LanguageProblem[] = [];
  const warnings: string[] = [];
  const elements = new Map<string, ParsedElement>();
  const members = new Map<string, string[]>();
  const connections: PluginConnectionInput[] = [];
  /** What is open at this line, innermost last: a namespace, or the class whose body is read. */
  const stack: Array<{ kind: "namespace" | "class"; key: string; line: number }> = [];
  let inNote = false;
  let noted = false;

  const namespace = () => [...stack].reverse().find((open) => open.kind === "namespace")?.key;

  const declare = (id: string, label?: string): ParsedElement => {
    const key = keyOf(id);
    const existing = elements.get(key);
    if (existing) {
      if (label) existing.name = label;
      return existing;
    }
    const created: ParsedElement = {
      key,
      name: label ?? nameOf(id),
      type: "container",
      technology: "class",
      ...(namespace() ? { parentKey: namespace() } : {}),
    };
    elements.set(key, created);
    return created;
  };
  const addMember = (key: string, member: string) =>
    members.set(key, [...(members.get(key) ?? []), member]);
  const stereotype = (key: string, word: string) => {
    const element = elements.get(key);
    if (element) element.technology = word;
  };

  for (const { line, text: content } of meaningfulLines(text).slice(1)) {
    const body = stack[stack.length - 1];
    if (body?.kind === "class") {
      if (content === "}") {
        stack.pop();
        continue;
      }
      const note = ANNOTATION.exec(content);
      if (note && !note[2]) stereotype(body.key, note[1]);
      else addMember(body.key, content);
      continue;
    }
    if (inNote) {
      if (/^end\s+note$/i.test(content)) inNote = false;
      continue;
    }
    if (NOTE.test(content)) {
      noted = true;
      problems.push(mermaidProblem("MMD_CLASS_NOTE_IGNORED", "warning", {}, line));
      continue;
    }
    if (IGNORED.test(content)) continue;
    if (content === "}") {
      stack.pop();
      continue;
    }
    const space = NAMESPACE_OPEN.exec(content);
    if (space) {
      elements.set(space[1], {
        key: space[1],
        name: space[1],
        type: "panel",
        ...(namespace() ? { parentKey: namespace() } : {}),
      });
      stack.push({ kind: "namespace", key: space[1], line });
      continue;
    }
    const opening = CLASS_OPEN.exec(content);
    if (opening) {
      const element = declare(opening[1], opening[2]);
      if (opening[3]) stack.push({ kind: "class", key: element.key, line });
      continue;
    }
    const relation = RELATION.exec(content);
    if (relation) {
      const [, left, leftCard, arrow, rightCard, right, written] = relation;
      const from = declare(left);
      const to = declare(right);
      const { reversed, word } = KIND[arrow as Arrow];
      const [source, target] = reversed ? [to, from] : [from, to];
      const cards = [leftCard, rightCard].filter(Boolean).join(" … ");
      const label = [
        word ? i18n.t(`languages.mermaid.class.${word}`) : "",
        written?.trim() ?? "",
        cards,
      ]
        .filter(Boolean)
        .join(" · ");
      connections.push({ source: source.key, target: target.key, ...(label ? { label } : {}) });
      continue;
    }
    const annotation = ANNOTATION.exec(content);
    if (annotation?.[2]) {
      stereotype(declare(annotation[2]).key, annotation[1]);
      continue;
    }
    const member = MEMBER.exec(content);
    if (member) {
      const element = declare(member[1]);
      const note = ANNOTATION.exec(member[2].trim());
      if (note && !note[2]) stereotype(element.key, note[1]);
      else addMember(element.key, member[2].trim());
      continue;
    }
    problems.push(mermaidProblem("MMD_CLASS_UNREAD_LINE", "error", { text: content }, line));
  }

  for (const open of stack) {
    problems.push(mermaidProblem("MMD_CLASS_UNCLOSED", "error", { id: open.key }, open.line));
  }
  if (noted) warnings.push(i18n.t("languages.mermaid.class.notesIgnored"));

  const parsed: ParsedElement[] = [...elements.values()].map((element) =>
    members.has(element.key)
      ? { ...element, description: members.get(element.key)!.join("\n") }
      : element,
  );
  return {
    result: {
      components: placeOnGrid(parsed, ctx.anchor),
      connections: mergeConnections(connections),
      warnings,
    },
    problems,
  };
}
