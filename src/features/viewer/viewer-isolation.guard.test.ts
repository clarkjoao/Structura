import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * The viewer is one component, `ViewerCanvas`, and it must stay a reader (ADR-0020). Whatever it
 * imports — directly, through a barrel or lazily — ships with it to every host that embeds it, so
 * the editor's modules must not be reachable from it: collaboration, persistence, the plugin
 * runtime, the text languages, a code editor, the router and the editor's store. What the canvas
 * needs from them it asks a context for, and the editor provides it above its routes
 * (`EditorCanvasProviders`); the viewer provides none and gets the empty default.
 *
 * The same holds for the library's entry (`src/view/StructuraView.tsx`): the canvas plus the element
 * and cloud registrations it draws with.
 *
 * The ceiling on reachable files keeps a new import from quietly dragging in a subtree that is
 * not forbidden by name. Lower it when the viewer gets smaller; raise it only on purpose.
 */
const MAX_REACHABLE_FILES = 270;

const ROOT = path.resolve(__dirname, "../../..");
const SRC = path.join(ROOT, "src");
const ENTRY = path.join(SRC, "features/viewer/components/ViewerCanvas.tsx");
/** What a host imports: the canvas plus the element and cloud registrations it draws with. */
const LIBRARY_ENTRY = path.join(SRC, "view/StructuraView.tsx");
// 410 -> 415: the code-level (C4 level 4) element is a built-in element the library draws, so its
// descriptor, node, panel and size module (plus the leaf imports they bring) ship with the registry.
const MAX_LIBRARY_FILES = 415;

interface Group {
  readonly id: string;
  readonly matches: (specifierOrFile: string) => boolean;
}

const rel = (file: string) => path.relative(ROOT, file).split(path.sep).join("/");

const GROUPS: readonly Group[] = [
  { id: "collaboration", matches: (f) => f.startsWith("src/features/collaboration/") },
  { id: "persistence", matches: (f) => f.startsWith("src/infrastructure/persistence/") },
  { id: "plugins", matches: (f) => f.startsWith("src/features/plugins/") },
  { id: "languages", matches: (f) => f.startsWith("src/features/languages/") },
  {
    id: "monaco",
    matches: (f) =>
      f.startsWith("src/lib/monaco/") ||
      f.startsWith("monaco-editor") ||
      f.startsWith("@monaco-editor"),
  },
  {
    id: "app-i18n",
    matches: (f) =>
      f === "src/infrastructure/i18n/i18n.ts" ||
      f === "src/infrastructure/i18n/index.ts" ||
      f.startsWith("i18next-browser-languagedetector"),
  },
  { id: "router", matches: (f) => f.startsWith("react-router") },
  { id: "diagram-store", matches: (f) => f === "src/features/diagram/store/diagram.store.ts" },
];

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx"];

function resolveFile(base: string): string | null {
  for (const ext of ["", ...EXTENSIONS]) {
    const candidate = base + ext;
    if (ext !== "" || /\.(ts|tsx|js|jsx)$/.test(base)) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
  }
  for (const ext of EXTENSIONS) {
    const candidate = path.join(base, "index" + ext);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/** The module specifiers a file imports at run time (type-only imports are erased). */
function specifiersOf(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const allTypes =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (clause.name === undefined &&
            named !== undefined &&
            ts.isNamedImports(named) &&
            named.elements.length > 0 &&
            named.elements.every((element) => element.isTypeOnly)));
      if (!allTypes) found.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !node.isTypeOnly
    ) {
      found.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] !== undefined &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      found.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

interface Reach {
  /** Every source file reachable from the entry. */
  readonly files: ReadonlySet<string>;
  /** For each forbidden group, the shortest chain of files from the entry to it. */
  readonly chains: ReadonlyMap<string, readonly string[]>;
}

function reachFrom(entry: string): Reach {
  const previous = new Map<string, string | null>([[entry, null]]);
  const chains = new Map<string, readonly string[]>();
  const chainTo = (file: string, last?: string): string[] => {
    const chain: string[] = last ? [last] : [];
    for (let at: string | null | undefined = file; at; at = previous.get(at)) chain.push(rel(at));
    return chain.reverse();
  };
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.shift()!;
    for (const specifier of specifiersOf(file)) {
      let target: string | null;
      if (specifier.startsWith("@/")) target = resolveFile(path.join(SRC, specifier.slice(2)));
      else if (specifier.startsWith("."))
        target = resolveFile(path.resolve(path.dirname(file), specifier));
      else {
        for (const group of GROUPS) {
          if (group.matches(specifier) && !chains.has(group.id)) {
            chains.set(group.id, chainTo(file, specifier));
          }
        }
        continue;
      }
      if (!target || previous.has(target)) continue;
      previous.set(target, file);
      queue.push(target);
      for (const group of GROUPS) {
        if (group.matches(rel(target)) && !chains.has(group.id)) {
          chains.set(group.id, chainTo(target));
        }
      }
    }
  }
  return { files: new Set(previous.keys()), chains };
}

const reach = reachFrom(ENTRY);

describe("the viewer reaches no editor module", () => {
  it("reaches none of the forbidden groups", () => {
    expect(
      [...reach.chains].map(([id, chain]) => `${id}: ${chain.join(" -> ")}`),
      "a forbidden module is reachable from the viewer",
    ).toEqual([]);
  });

  it("does not grow past the ceiling of reachable files", () => {
    expect(reach.files.size).toBeLessThanOrEqual(MAX_REACHABLE_FILES);
  });
});

const libraryReach = reachFrom(LIBRARY_ENTRY);

describe("the library entry reaches no editor module", () => {
  it("reaches none of the forbidden groups", () => {
    expect(
      [...libraryReach.chains].map(([id, chain]) => `${id}: ${chain.join(" -> ")}`),
      "a forbidden module is reachable from @structura/view",
    ).toEqual([]);
  });

  it("does not grow past the ceiling of reachable files", () => {
    expect(libraryReach.files.size).toBeLessThanOrEqual(MAX_LIBRARY_FILES);
  });
});

describe("there is one read-only canvas", () => {
  /** The reader's projection and policy are used by the viewer, and defined in canvas/core. */
  const READER_ONLY = /\b(readPolicy|projectReadDiagram)\b/;
  const ALLOWED = ["src/features/canvas/core/", "src/features/viewer/"];

  function sources(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sources(full);
      return /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
    });
  }

  it("builds the reader's canvas only in the viewer", () => {
    const offenders = sources(SRC)
      .map(rel)
      .filter((file) => !ALLOWED.some((prefix) => file.startsWith(prefix)))
      .filter((file) => READER_ONLY.test(fs.readFileSync(path.join(ROOT, file), "utf8")));
    expect(offenders).toEqual([]);
  });
});
