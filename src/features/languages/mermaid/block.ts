import type {
  ImportContext,
  ImportResult,
  PluginConnectionInput,
  PluginFlowShape,
} from "@/features/plugins/plugin.types";
import type { LanguageProblem } from "../language.types";
import { meaningfulLines } from "./header";
import { mergeConnections, placeOnGrid, type ParsedElement } from "./place";
import { mermaidProblem } from "./problems";

/**
 * Mermaid `block-beta` / `block` (ADR-0015): blocks as process steps in their shape, a nested
 * `block:id` as a panel and `a --> b` as a connection. The grid (`columns N`, `:span`, `space`) is
 * read and dropped: Structura arranges every imported diagram itself, so a block diagram keeps its
 * blocks, shapes, nesting and arrows, not its cell positions. Styling is ignored.
 */

/** Openers, longest first, with their closer and the shape the block gets. */
const SHAPES: ReadonlyArray<{ open: string; close: string; shape: PluginFlowShape }> = [
  // No plain circle among the shapes: the host's `circle` is the start marker. A pill is closest.
  { open: "((", close: "))", shape: "stadium" },
  { open: "([", close: "])", shape: "stadium" },
  { open: "[(", close: ")]", shape: "cylinder" },
  { open: "[[", close: "]]", shape: "subroutine" },
  { open: "{{", close: "}}", shape: "hexagon" },
  { open: "[/", close: "/]", shape: "parallelogram" },
  { open: "[\\", close: "\\]", shape: "parallelogram" },
  { open: "<[", close: "]>", shape: "rectangle" },
  { open: "(", close: ")", shape: "rounded" },
  { open: "{", close: "}", shape: "diamond" },
  { open: "[", close: "]", shape: "rectangle" },
  { open: ">", close: "]", shape: "rectangle" },
];

interface Item {
  key: string;
  span: number;
  /** A leaf's label and shape, or a nested block's children. */
  name: string;
  shape?: PluginFlowShape;
  children?: Container;
  space?: boolean;
}
interface Container {
  columns: number | null;
  items: Item[];
}

const EDGE = new RegExp(
  String.raw`^([\w-]+)\s*(?:--\s*(?:"([^"]*)"|([^"\s>-][^>]*?))\s*-->|-->|---|==>|-\.->)\s*([\w-]+)$`,
);

/** Reads `id`, `id["label"]`, `id(("label"))`, `id:2`, `space:3`… from `text`, or null. */
function scanItems(text: string): Item[] | null {
  const items: Item[] = [];
  let at = 0;
  const skip = () => {
    while (at < text.length && /\s/.test(text[at])) at += 1;
  };
  skip();
  while (at < text.length) {
    const id = /^[\w-]+/.exec(text.slice(at))?.[0];
    if (!id) return null;
    at += id.length;
    let name = id;
    let shape: PluginFlowShape = "rectangle";
    const form = SHAPES.find((candidate) => text.startsWith(candidate.open, at));
    if (form) {
      at += form.open.length;
      let label: string;
      if (text[at] === '"') {
        const end = text.indexOf('"', at + 1);
        if (end < 0) return null;
        label = text.slice(at + 1, end);
        at = end + 1;
        if (!text.startsWith(form.close, at)) return null;
      } else {
        const end = text.indexOf(form.close, at);
        if (end < 0) return null;
        label = text.slice(at, end);
        at = end;
      }
      at += form.close.length;
      // A block arrow names its direction after the shape: `id<["text"]>(right)`.
      if (form.open === "<[") at += /^\(\w+\)/.exec(text.slice(at))?.[0].length ?? 0;
      name = label.trim() || id;
      shape = form.shape;
    }
    let span = 1;
    const spanned = /^:(\d+)/.exec(text.slice(at));
    if (spanned) {
      span = Math.max(1, Number(spanned[1]));
      at += spanned[0].length;
    }
    items.push({ key: id, name, shape, span, space: id === "space" && !form });
    if (at < text.length && !/\s/.test(text[at])) return null;
    skip();
  }
  return items;
}

/** The items as elements: a nested block is a panel, a leaf a step in its shape. `space` is nothing. */
function flatten(container: Container, parentKey: string | undefined, out: ParsedElement[]): void {
  for (const item of container.items) {
    if (item.space) continue;
    if (item.children) {
      out.push({
        key: item.key,
        name: item.name,
        type: "panel",
        ...(parentKey ? { parentKey } : {}),
      });
      flatten(item.children, item.key, out);
    } else {
      out.push({
        key: item.key,
        name: item.name,
        type: "process-node",
        flowShape: item.shape,
        ...(parentKey ? { parentKey } : {}),
      });
    }
  }
}

export function readBlock(
  text: string,
  ctx: Pick<ImportContext, "anchor">,
): { result: ImportResult; problems: LanguageProblem[] } {
  const problems: LanguageProblem[] = [];
  const root: Container = { columns: null, items: [] };
  const stack: Array<{ container: Container; key: string; line: number }> = [];
  const edges: Array<{ source: string; target: string; label?: string; line: number }> = [];
  const current = () => stack[stack.length - 1]?.container ?? root;

  for (const { line, text: content } of meaningfulLines(text).slice(1)) {
    if (/^(classDef|class|style|title|accTitle|accDescr|linkStyle)\b/.test(content)) continue;
    const columns = /^columns\s+(\d+)$/.exec(content);
    if (columns) {
      current().columns = Math.max(1, Number(columns[1]));
      continue;
    }
    const open = /^block(?::([\w-]+))?(?::(\d+))?$/.exec(content);
    if (open) {
      const key = open[1] ?? `block-${line}`;
      const container: Container = { columns: null, items: [] };
      current().items.push({
        key,
        name: key,
        span: open[2] ? Math.max(1, Number(open[2])) : 1,
        children: container,
      });
      stack.push({ container, key, line });
      continue;
    }
    if (content === "end") {
      if (stack.pop() === undefined) {
        problems.push(mermaidProblem("MMD_BLOCK_STRAY_END", "warning", {}, line));
      }
      continue;
    }
    const edge = EDGE.exec(content);
    if (edge) {
      const label = (edge[2] ?? edge[3])?.trim();
      edges.push({ source: edge[1], target: edge[4], ...(label ? { label } : {}), line });
      continue;
    }
    const items = scanItems(content);
    if (items) {
      current().items.push(...items);
      continue;
    }
    problems.push(mermaidProblem("MMD_BLOCK_UNREAD_LINE", "error", { text: content }, line));
  }
  for (const open of stack) {
    problems.push(mermaidProblem("MMD_BLOCK_UNCLOSED", "error", { id: open.key }, open.line));
  }

  const elements: ParsedElement[] = [];
  flatten(root, undefined, elements);
  const known = new Set(elements.map((e) => e.key));
  const connections: PluginConnectionInput[] = [];
  for (const { source, target, label, line } of edges) {
    const missing = [source, target].find((end) => !known.has(end));
    if (missing) {
      problems.push(mermaidProblem("MMD_BLOCK_UNKNOWN_END", "error", { id: missing }, line));
      continue;
    }
    connections.push({ source, target, ...(label ? { label } : {}) });
  }
  return {
    result: {
      components: placeOnGrid(elements, ctx.anchor),
      connections: mergeConnections(connections),
      warnings: [],
    },
    problems,
  };
}
