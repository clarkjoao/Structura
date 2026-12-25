import type { Component, Connection, NodeLayout } from "@/features/diagram";
import type { C4Component } from "@/features/diagram/model/component.types";
import { generateId } from "@/features/diagram";

/**
 * Tolerant Structurizr DSL import for the subset `export-structurizr.ts` writes: people, software
 * systems, containers, components (nested as in the DSL) and the relationships between them.
 *
 * Tolerant means: anything else (views, styles, configuration, deployment, `!directives`, `group`
 * wrappers it does not need, unknown keywords, relationships to unknown identifiers) is skipped
 * and reported in `skipped`, never thrown. The same result shape as the draw.io import, so it goes
 * through `importDrawioResult`.
 */

export interface StructurizrImportResult {
  components: Component[];
  connections: Connection[];
  layouts: NodeLayout[];
  skipped: string[];
}

interface Token {
  text: string;
  /** A quoted string (or text block), as opposed to a bare word or punctuation. */
  quoted: boolean;
}

interface Statement {
  tokens: Token[];
  block: Statement[] | null;
}

const PUNCTUATION = new Set(["{", "}", "="]);

/** Splits DSL text into lines of tokens, dropping comments. `\` at the end joins two lines. */
function tokenize(source: string): Token[][] {
  const lines: Token[][] = [];
  let line: Token[] = [];
  const endLine = () => {
    lines.push(line);
    line = [];
  };

  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];

    if (ch === "\n") {
      endLine();
      i++;
    } else if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
    } else if (ch === "\\" && /^\\[ \t]*\r?\n/.test(source.slice(i, i + 8))) {
      // Line continuation.
      i = source.indexOf("\n", i) + 1;
    } else if (ch === "#" || (ch === "/" && source[i + 1] === "/")) {
      while (i < n && source[i] !== "\n") i++;
    } else if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      for (let k = i; k < stop; k++) if (source[k] === "\n") endLine();
      i = stop;
    } else if (source.startsWith('"""', i)) {
      const end = source.indexOf('"""', i + 3);
      const stop = end === -1 ? n : end;
      line.push({ text: source.slice(i + 3, stop).trim(), quoted: true });
      i = end === -1 ? n : end + 3;
    } else if (ch === '"') {
      let text = "";
      i++;
      while (i < n && source[i] !== '"' && source[i] !== "\n") {
        if (source[i] === "\\" && i + 1 < n && (source[i + 1] === '"' || source[i + 1] === "\\")) {
          text += source[i + 1];
          i += 2;
        } else {
          text += source[i++];
        }
      }
      if (source[i] === '"') i++;
      line.push({ text, quoted: true });
    } else if (PUNCTUATION.has(ch)) {
      line.push({ text: ch, quoted: false });
      i++;
    } else if (ch === "-" && source[i + 1] === ">") {
      line.push({ text: "->", quoted: false });
      i += 2;
    } else {
      let end = i;
      while (end < n && !/[\s"{}=]/.test(source[end]) && !source.startsWith("->", end)) end++;
      if (end === i) end = i + 1;
      line.push({ text: source.slice(i, end), quoted: false });
      i = end;
    }
  }
  endLine();
  return lines;
}

/** Groups token lines into statements with `{ … }` blocks. Unbalanced braces are tolerated. */
function parseStatements(lines: Token[][]): Statement[] {
  const root: Statement[] = [];
  const stack: Statement[][] = [root];
  let last = null as Statement | null;

  const current = () => stack[stack.length - 1];
  const open = (statement: Statement) => {
    statement.block = [];
    stack.push(statement.block);
  };

  for (const line of lines) {
    if (line.length === 0) continue;
    const tokens: Token[] = [];
    let statement: Statement | null = null;
    const flush = () => {
      if (tokens.length === 0) return;
      statement = { tokens: [...tokens], block: null };
      current().push(statement);
      last = statement;
      tokens.length = 0;
    };

    for (const token of line) {
      if (!token.quoted && token.text === "{") {
        if (tokens.length > 0) {
          flush();
          if (statement) open(statement);
        } else if (last && last.block === null) {
          open(last);
        } else {
          // A bare block: treat it as a transparent group.
          const anonymous: Statement = { tokens: [], block: null };
          current().push(anonymous);
          open(anonymous);
        }
      } else if (!token.quoted && token.text === "}") {
        flush();
        if (stack.length > 1) stack.pop();
        last = null;
      } else {
        tokens.push(token);
      }
    }
    flush();
  }
  return root;
}

type ElementKind = "person" | "system" | "container" | "component";

const KEYWORD_KIND: Record<string, ElementKind> = {
  person: "person",
  softwaresystem: "system",
  container: "container",
  component: "component",
};

/** The element kinds a given kind may be nested in. */
const VALID_PARENTS: Record<ElementKind, ElementKind[]> = {
  person: [],
  system: [],
  container: ["system"],
  component: ["container"],
};

interface ParsedElement {
  kind: ElementKind;
  /** The DSL identifier (dotted for nested ones under hierarchical identifiers), or null. */
  ident: string | null;
  name: string;
  description: string;
  technology: string;
  tags: string[];
  parent: ParsedElement | null;
  children: ParsedElement[];
  id: string;
}

interface ParsedRelationship {
  from: string;
  to: string;
  description: string;
  technology: string;
  owner: ParsedElement | null;
}

const lower = (token: Token | undefined) => (token ? token.text.toLowerCase() : "");

/** Walks the statements under `model`, collecting elements and relationships. */
class ModelReader {
  readonly elements: ParsedElement[] = [];
  readonly relationships: ParsedRelationship[] = [];
  readonly skipped: string[] = [];

  read(statements: Statement[], parent: ParsedElement | null): void {
    for (const statement of statements) this.readStatement(statement, parent);
  }

  private readStatement(statement: Statement, parent: ParsedElement | null): void {
    const { tokens } = statement;
    if (tokens.length === 0) {
      // Anonymous block: transparent.
      if (statement.block) this.read(statement.block, parent);
      return;
    }

    const arrow = tokens.findIndex((t) => !t.quoted && t.text === "->");
    if (arrow > 0) {
      this.readRelationship(tokens, arrow, parent);
      return;
    }

    const hasIdent = tokens.length > 2 && !tokens[1].quoted && tokens[1].text === "=";
    const ident = hasIdent ? tokens[0].text : null;
    const keywordIndex = hasIdent ? 2 : 0;
    const keyword = lower(tokens[keywordIndex]);
    const kind = tokens[keywordIndex].quoted ? undefined : KEYWORD_KIND[keyword];

    if (kind) {
      this.readElement(statement, kind, ident, keywordIndex, parent);
    } else if (keyword === "group" || keyword === "enterprise") {
      // A visual/organisational wrapper: its members belong to the enclosing element.
      if (statement.block) this.read(statement.block, parent);
    } else {
      this.skipped.push(`structurizr:${tokens[keywordIndex].text || "statement"}`);
    }
  }

  private readElement(
    statement: Statement,
    kind: ElementKind,
    ident: string | null,
    keywordIndex: number,
    parent: ParsedElement | null,
  ): void {
    const args = statement.tokens.slice(keywordIndex + 1).map((t) => t.text);
    const hasTech = kind === "container" || kind === "component";
    const [name = "", description = "", second = "", third = ""] = args;
    const technology = hasTech ? second : "";
    const tagsText = hasTech ? third : second;

    if (!name) {
      this.skipped.push(`structurizr:${kind}-without-name`);
      return;
    }

    // Structurizr only nests a container in a system and a component in a container; elsewhere the
    // element is imported at the top level rather than dropped.
    const validParent = parent && VALID_PARENTS[kind].includes(parent.kind) ? parent : null;
    const element: ParsedElement = {
      kind,
      ident,
      name,
      description,
      technology,
      tags: tagsText
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      parent: validParent,
      children: [],
      id: generateId("el"),
    };
    this.elements.push(element);
    validParent?.children.push(element);
    if (statement.block) this.read(statement.block, element);
  }

  private readRelationship(tokens: Token[], arrow: number, owner: ParsedElement | null): void {
    const from = tokens[arrow - 1]?.text;
    const to = tokens[arrow + 1]?.text;
    const args = tokens.slice(arrow + 2).map((t) => t.text);
    if (!from || !to) {
      this.skipped.push("structurizr:relationship-incomplete");
      return;
    }
    this.relationships.push({
      from,
      to,
      description: args[0] ?? "",
      technology: args[1] ?? "",
      owner,
    });
  }
}

/** Finds the `model` block, unwrapping `workspace` when present; falls back to the whole text. */
function findModel(statements: Statement[]): Statement[] {
  const workspace = statements.find((s) => lower(s.tokens[0]) === "workspace" && s.block);
  const body = workspace?.block ?? statements;
  const model = body.find((s) => lower(s.tokens[0]) === "model" && s.block);
  return model?.block ?? body;
}

function collectSkippedSections(statements: Statement[]): string[] {
  const workspace = statements.find((s) => lower(s.tokens[0]) === "workspace" && s.block);
  const body = workspace?.block ?? statements;
  return body
    .filter((s) => s.tokens.length > 0 && lower(s.tokens[0]) !== "model")
    .map((s) => `structurizr:${s.tokens[0].text}`);
}

const GRID_COLUMNS = 3;
const NODE_SIZE = { width: 240, height: 120 };
const GAP = 60;
const PAD = 40;
const HEADER = 50;

interface Box {
  width: number;
  height: number;
}

/** Lays children out on a grid inside their parent; returns the size the parent needs. */
function placeChildren(
  children: ParsedElement[],
  layouts: Map<string, NodeLayout>,
  sizeOf: Map<ParsedElement, Box>,
): Box {
  const columns = Math.min(GRID_COLUMNS, Math.max(children.length, 1));
  const sizes = children.map((child) => sizeOf.get(child) ?? NODE_SIZE);
  const colWidths: number[] = Array.from({ length: columns }, () => 0);
  const rowHeights: number[] = [];
  sizes.forEach((size, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    colWidths[col] = Math.max(colWidths[col], size.width);
    rowHeights[row] = Math.max(rowHeights[row] ?? 0, size.height);
  });
  const colX = colWidths.map((_, c) => colWidths.slice(0, c).reduce((a, w) => a + w + GAP, 0));
  const rowY = rowHeights.map((_, r) => rowHeights.slice(0, r).reduce((a, h) => a + h + GAP, 0));
  children.forEach((child, index) => {
    const size = sizes[index];
    layouts.set(child.id, {
      elementId: child.id,
      x: colX[index % columns],
      y: rowY[Math.floor(index / columns)],
      width: size.width,
      height: size.height,
    });
  });
  const contentWidth = colWidths.reduce((a, w) => a + w, 0) + GAP * (columns - 1);
  const contentHeight = rowHeights.reduce((a, h) => a + h, 0) + GAP * (rowHeights.length - 1);
  return { width: contentWidth, height: contentHeight };
}

function layoutAll(
  elements: ParsedElement[],
  center: { x: number; y: number },
): Map<string, NodeLayout> {
  const layouts = new Map<string, NodeLayout>();
  const sizeOf = new Map<ParsedElement, Box>();

  // Bottom-up: a parent is sized to hold its children, which sit relative to it.
  const measure = (element: ParsedElement): void => {
    element.children.forEach(measure);
    if (element.children.length === 0) {
      sizeOf.set(element, NODE_SIZE);
      return;
    }
    const content = placeChildren(element.children, layouts, sizeOf);
    // Children are offset inside the parent's padding and header.
    for (const child of element.children) {
      const layout = layouts.get(child.id);
      if (layout) {
        layout.x += PAD;
        layout.y += PAD + HEADER;
      }
    }
    sizeOf.set(element, {
      width: Math.max(NODE_SIZE.width, content.width + PAD * 2),
      height: Math.max(NODE_SIZE.height, content.height + PAD * 2 + HEADER),
    });
  };

  const roots = elements.filter((element) => !element.parent);
  roots.forEach(measure);
  const content = placeChildren(roots, layouts, sizeOf);
  for (const root of roots) {
    const layout = layouts.get(root.id);
    if (layout) {
      layout.x += center.x - content.width / 2;
      layout.y += center.y - content.height / 2;
    }
  }
  for (const element of elements) {
    const layout = layouts.get(element.id);
    const size = sizeOf.get(element);
    if (layout && size) {
      layout.width = size.width;
      layout.height = size.height;
    }
  }
  return layouts;
}

/** True when the text looks like a Structurizr workspace, for a paste to claim it. */
export function looksLikeStructurizrDsl(text: string): boolean {
  const lines = tokenize(text);
  const first = lines.find((line) => line.length > 0);
  if (!first || first[0].quoted) return false;
  const head = first[0].text.toLowerCase();
  if (head === "workspace") return first.some((t) => !t.quoted && t.text === "{");
  return false;
}

export function parseStructurizrDsl(
  source: string,
  center: { x: number; y: number } = { x: 0, y: 0 },
): StructurizrImportResult {
  const statements = parseStatements(tokenize(source));
  const reader = new ModelReader();
  reader.read(findModel(statements), null);

  const skipped = [...collectSkippedSections(statements), ...reader.skipped];

  // Identifier lookup: the bare identifier and, when nested, its dotted path (hierarchical ids).
  const byIdent = new Map<string, ParsedElement>();
  const pathOf = (element: ParsedElement): string | null => {
    if (!element.ident) return null;
    return element.parent?.ident ? `${pathOf(element.parent)}.${element.ident}` : element.ident;
  };
  for (const element of reader.elements) {
    if (element.ident && !byIdent.has(element.ident)) byIdent.set(element.ident, element);
    const path = pathOf(element);
    if (path && !byIdent.has(path)) byIdent.set(path, element);
  }

  const components: Component[] = reader.elements.map((element) => {
    const component: C4Component = {
      id: element.id,
      type: element.kind,
      name: element.name,
      description: element.description,
      parentId: element.parent?.id ?? null,
    };
    if (element.technology) component.technology = element.technology;
    if (element.tags.length > 0) component.tags = element.tags;
    return component;
  });

  const connections: Connection[] = [];
  for (const relationship of reader.relationships) {
    const resolve = (ref: string) =>
      ref === "this" ? relationship.owner : (byIdent.get(ref) ?? null);
    const from = resolve(relationship.from);
    const to = resolve(relationship.to);
    if (!from || !to || from === to) {
      skipped.push(`structurizr:relationship ${relationship.from} -> ${relationship.to}`);
      continue;
    }
    const connection: Connection = {
      id: generateId("conn"),
      sourceId: from.id,
      targetId: to.id,
      label: relationship.description,
    };
    if (relationship.technology) connection.technology = relationship.technology;
    connections.push(connection);
  }

  const layoutById = layoutAll(reader.elements, center);
  const layouts = reader.elements.flatMap((element) => {
    const layout = layoutById.get(element.id);
    return layout ? [layout] : [];
  });

  return { components, connections, layouts, skipped };
}
