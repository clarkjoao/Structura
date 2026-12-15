import i18n from "@/infrastructure/i18n";
import type {
  ImportContext,
  ImportResult,
  PluginTableColumn,
} from "@/features/plugins/plugin.types";
import type { LanguageProblem } from "../language.types";
import { meaningfulLines } from "./header";
import { placeOnGrid, type ParsedElement } from "./place";
import { mermaidProblem } from "./problems";

/**
 * Mermaid `erDiagram` (ADR-0015): entities as database tables with their columns and keys.
 * Relationships are written into both tables' descriptions, not drawn: the canvas takes no edge
 * out of a table (`canBeConnectionSource`), so one warning says where they went.
 */

/** `CUSTOMER {`, `"Line Item" {`, `p[Person] {`. */
const ENTITY_OPEN = /^("[^"]+"|[\w-]+)(?:\[("[^"]+"|[^\]]+)\])?\s*\{\s*$/;
const ENTITY_ALONE = /^("[^"]+"|[\w-]+)(?:\[("[^"]+"|[^\]]+)\])?$/;
/** `string name PK, FK "comment"` — a type, a name, optional keys, an optional comment. */
const ATTRIBUTE =
  /^([\w().,[\]?<>-]+)\s+(\*?[\w-]+)(?:\s+((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:\s+"[^"]*")?$/;
const IGNORED = /^(direction|classDef|class|style|title|accTitle|accDescr)\b/;

/** Symbol cardinalities, read from each entity's side. */
const LEFT: Record<string, string> = { "|o": "0..1", "||": "1", "}o": "0..N", "}|": "1..N" };
const RIGHT: Record<string, string> = { "o|": "0..1", "||": "1", "o{": "0..N", "|{": "1..N" };
const SYMBOL_RELATION =
  /^("[^"]+"|[\w-]+)\s*(\|o|\|\||\}o|\}\|)(--|\.\.)(o\||\|\||o\{|\|\{)\s*("[^"]+"|[\w-]+)\s*:\s*(.+)$/;

/** Word cardinalities (`only one`, `zero or more`…). */
const WORDS: ReadonlyArray<[RegExp, string]> = [
  [/^(zero or one|one or zero)$/, "0..1"],
  [/^(only one|1)$/, "1"],
  [/^(zero or more|zero or many|many\(0\)|0\+)$/, "0..N"],
  [/^(one or more|one or many|many\(1\)|1\+)$/, "1..N"],
];
const WORD_RELATION =
  /^("[^"]+"|[\w-]+)\s+(.+?)\s+(?:optionally to|to)\s+(.+?)\s+("[^"]+"|[\w-]+)\s*:\s*(.+)$/;

const unquote = (text: string) => text.trim().replace(/^"(.*)"$/, "$1");

function wordCardinality(text: string): string | null {
  const found = WORDS.find(([pattern]) => pattern.test(text.trim()));
  return found ? found[1] : null;
}

interface Relationship {
  from: string;
  to: string;
  label: string;
  fromCard: string;
  toCard: string;
}

function readRelationship(content: string): Relationship | null {
  const symbol = SYMBOL_RELATION.exec(content);
  if (symbol) {
    const [, from, left, , right, to, label] = symbol;
    return {
      from: unquote(from),
      to: unquote(to),
      label: unquote(label),
      fromCard: LEFT[left],
      toCard: RIGHT[right],
    };
  }
  const words = WORD_RELATION.exec(content);
  if (words) {
    const [, from, left, right, to, label] = words;
    const fromCard = wordCardinality(left);
    const toCard = wordCardinality(right);
    if (fromCard && toCard) {
      return { from: unquote(from), to: unquote(to), label: unquote(label), fromCard, toCard };
    }
  }
  return null;
}

function readAttribute(content: string): PluginTableColumn | null {
  const match = ATTRIBUTE.exec(content);
  if (!match) return null;
  const [, rawType, rawName, keys = ""] = match;
  const flags = new Set(keys.split(",").map((key) => key.trim()));
  const nullable = rawType.endsWith("?");
  return {
    name: rawName.replace(/^\*/, ""),
    dataType: rawType.replace(/\?$/, ""),
    ...(flags.has("PK") || rawName.startsWith("*") ? { primaryKey: true } : {}),
    ...(flags.has("FK") ? { foreignKey: true } : {}),
    ...(flags.has("UK") ? { unique: true } : {}),
    ...(nullable ? { nullable: true } : {}),
  };
}

export function readEr(
  text: string,
  ctx: Pick<ImportContext, "anchor">,
): { result: ImportResult; problems: LanguageProblem[] } {
  const problems: LanguageProblem[] = [];
  const tables = new Map<string, ParsedElement & { columns: PluginTableColumn[] }>();
  const relationships: Relationship[] = [];
  const table = (key: string, label?: string) => {
    const existing = tables.get(key);
    if (existing) {
      if (label) existing.name = label;
      return existing;
    }
    const created: ParsedElement & { columns: PluginTableColumn[] } = {
      key,
      name: label ?? key,
      type: "db-table",
      columns: [],
    };
    tables.set(key, created);
    return created;
  };

  let open: { key: string; line: number } | null = null;
  for (const { line, text: content } of meaningfulLines(text).slice(1)) {
    if (open) {
      if (content === "}") {
        open = null;
        continue;
      }
      const column = readAttribute(content);
      if (column) table(open.key).columns.push(column);
      else
        problems.push(mermaidProblem("MMD_ER_UNREAD_ATTRIBUTE", "error", { text: content }, line));
      continue;
    }
    if (IGNORED.test(content)) continue;
    const opening = ENTITY_OPEN.exec(content);
    if (opening) {
      const key = unquote(opening[1]);
      table(key, opening[2] ? unquote(opening[2]) : undefined);
      open = { key, line };
      continue;
    }
    const relationship = readRelationship(content);
    if (relationship) {
      table(relationship.from);
      table(relationship.to);
      relationships.push(relationship);
      continue;
    }
    const alone = ENTITY_ALONE.exec(content);
    if (alone) {
      table(unquote(alone[1]), alone[2] ? unquote(alone[2]) : undefined);
      continue;
    }
    problems.push(mermaidProblem("MMD_ER_UNREAD_LINE", "error", { text: content }, line));
  }
  if (open) {
    problems.push(mermaidProblem("MMD_ER_UNCLOSED_ENTITY", "error", { id: open.key }, open.line));
  }

  const notes = new Map<string, string[]>();
  const note = (key: string, text: string) => notes.set(key, [...(notes.get(key) ?? []), text]);
  for (const r of relationships) {
    const values = { label: r.label, from: r.fromCard, to: r.toCard };
    note(
      r.from,
      i18n.t("languages.mermaid.er.outgoing", { ...values, other: tables.get(r.to)?.name ?? r.to }),
    );
    note(
      r.to,
      i18n.t("languages.mermaid.er.incoming", {
        ...values,
        other: tables.get(r.from)?.name ?? r.from,
      }),
    );
  }
  const elements: ParsedElement[] = [...tables.values()].map((t) =>
    notes.has(t.key) ? { ...t, description: notes.get(t.key)!.join("\n") } : t,
  );

  return {
    result: {
      components: placeOnGrid(elements, ctx.anchor),
      connections: [],
      warnings:
        relationships.length > 0
          ? [
              i18n.t("languages.mermaid.er.relationshipsInDescriptions", {
                count: relationships.length,
              }),
            ]
          : [],
    },
    problems,
  };
}
