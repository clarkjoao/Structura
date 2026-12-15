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
 * Mermaid `stateDiagram` / `stateDiagram-v2` (ADR-0015): states as rounded process steps,
 * composite states as nested panels, `[*]` as a start or an end, `<<choice>>` as a decision and
 * `<<fork>>` / `<<join>>` as a junction; a transition is a connection with its label. Notes,
 * direction, styling and the `--` that splits a composite into concurrent regions are ignored
 * (the last with a warning: the regions would merge into one).
 */

const NAME = String.raw`[\w.-]+`;
const END_OR_START = String.raw`\[\*\]`;
const TRANSITION = new RegExp(
  String.raw`^(${END_OR_START}|${NAME})\s*-->\s*(${END_OR_START}|${NAME})(?:\s*:\s*(.*))?$`,
);
/** `state "Long name" as id`, optionally opening a composite. */
const STATE_ALIAS = new RegExp(String.raw`^state\s+"([^"]+)"\s+as\s+(${NAME})\s*(\{)?$`);
/** `state id <<choice>>`. */
const STATE_STEREOTYPE = new RegExp(String.raw`^state\s+(${NAME})\s*<<\s*(choice|fork|join)\s*>>$`);
/** `state id {` or `state "Label" as id {` (handled above). */
const STATE_OPEN = new RegExp(String.raw`^state\s+(${NAME})\s*\{$`);
const STATE_PLAIN = new RegExp(String.raw`^state\s+(${NAME})$`);
const DESCRIPTION = new RegExp(String.raw`^(${NAME})\s*:\s*(.+)$`);
const ALONE = new RegExp(`^(${NAME})$`);
const IGNORED =
  /^(direction|classDef|class|style|title|accTitle|accDescr|hide|scale|click|link|callback)\b/;
const NOTE_OPEN = /^note\b/i;

export function readState(
  text: string,
  ctx: Pick<ImportContext, "anchor">,
): { result: ImportResult; problems: LanguageProblem[] } {
  const problems: LanguageProblem[] = [];
  const warnings: string[] = [];
  const elements = new Map<string, ParsedElement>();
  const connections: PluginConnectionInput[] = [];
  /** The composite states open at this line, innermost last. */
  const stack: Array<{ key: string; line: number }> = [];
  let concurrencyWarned = false;
  let inNote = false;

  const parent = () => stack[stack.length - 1]?.key;

  const state = (key: string, name?: string): ParsedElement => {
    const existing = elements.get(key);
    if (existing) {
      if (name) existing.name = name;
      return existing;
    }
    const created: ParsedElement = {
      key,
      name: name ?? key,
      type: "process-node",
      flowShape: "rounded",
      ...(parent() ? { parentKey: parent() } : {}),
    };
    elements.set(key, created);
    return created;
  };

  /** A composite state: the same element, as a panel. */
  const composite = (key: string, name?: string, line = 0) => {
    const element = state(key, name);
    element.type = "panel";
    delete element.flowShape;
    stack.push({ key, line });
  };

  /** `[*]` is one start and one end per composite (or per diagram, outside every composite). */
  const marker = (role: "start" | "end"): string => {
    const scope = parent() ?? "";
    const key = `__${role}__${scope}`;
    if (!elements.has(key)) {
      elements.set(key, {
        key,
        name: i18n.t(`languages.mermaid.state.${role}`),
        type: "process-node",
        flowShape: role,
        ...(parent() ? { parentKey: parent() } : {}),
      });
    }
    return key;
  };

  for (const { line, text: content } of meaningfulLines(text).slice(1)) {
    if (inNote) {
      if (/^end\s+note$/i.test(content)) inNote = false;
      continue;
    }
    if (NOTE_OPEN.test(content)) {
      // `note left of A : text` is one line; `note right of A` ... `end note` spans lines.
      if (!/:/.test(content)) inNote = true;
      problems.push(mermaidProblem("MMD_STATE_NOTE_IGNORED", "warning", {}, line));
      continue;
    }
    if (IGNORED.test(content)) continue;
    if (content === "--") {
      if (!concurrencyWarned) {
        concurrencyWarned = true;
        problems.push(mermaidProblem("MMD_STATE_CONCURRENCY_IGNORED", "warning", {}, line));
      }
      continue;
    }
    if (content === "}") {
      if (stack.pop() === undefined) {
        problems.push(mermaidProblem("MMD_STATE_STRAY_END", "warning", {}, line));
      }
      continue;
    }

    const alias = STATE_ALIAS.exec(content);
    if (alias) {
      if (alias[3]) composite(alias[2], alias[1], line);
      else state(alias[2], alias[1]);
      continue;
    }
    const stereotype = STATE_STEREOTYPE.exec(content);
    if (stereotype) {
      const element = state(stereotype[1]);
      element.flowShape = stereotype[2] === "choice" ? "diamond" : "junction-and";
      continue;
    }
    const open = STATE_OPEN.exec(content);
    if (open) {
      composite(open[1], undefined, line);
      continue;
    }
    const plain = STATE_PLAIN.exec(content);
    if (plain) {
      state(plain[1]);
      continue;
    }
    const transition = TRANSITION.exec(content);
    if (transition) {
      const [, from, to, label] = transition;
      const source = from === "[*]" ? marker("start") : state(from).key;
      const target = to === "[*]" ? marker("end") : state(to).key;
      connections.push({
        source,
        target,
        ...(label?.trim() ? { label: label.trim() } : {}),
      });
      continue;
    }
    const description = DESCRIPTION.exec(content);
    if (description) {
      const element = state(description[1]);
      element.description = [element.description, description[2].trim()].filter(Boolean).join("\n");
      continue;
    }
    const alone = ALONE.exec(content);
    if (alone) {
      state(alone[1]);
      continue;
    }
    problems.push(mermaidProblem("MMD_STATE_UNREAD_LINE", "error", { text: content }, line));
  }

  for (const open of stack) {
    problems.push(mermaidProblem("MMD_STATE_UNCLOSED", "error", { id: open.key }, open.line));
  }
  if (problems.some((p) => p.code === "MMD_STATE_NOTE_IGNORED")) {
    warnings.push(i18n.t("languages.mermaid.state.notesIgnored"));
  }
  if (concurrencyWarned) warnings.push(i18n.t("languages.mermaid.state.concurrencyIgnored"));

  return {
    result: {
      components: placeOnGrid([...elements.values()], ctx.anchor),
      connections: mergeConnections(connections),
      warnings,
    },
    problems,
  };
}
