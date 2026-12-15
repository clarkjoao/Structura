/**
 * Mermaid recognition (ADR-0015): the block's meaningful lines and its header. A leaf with no
 * imports, shared by the Mermaid language and the guided kind's reader.
 */

export type MermaidHeader =
  | "flowchart"
  | "graph"
  | "swimlane-beta"
  | "journey"
  | "sequenceDiagram"
  | "architecture-beta"
  | "C4Context"
  | "C4Container"
  | "C4Component"
  | "C4Dynamic"
  | "C4Deployment"
  | "erDiagram"
  | "stateDiagram"
  | "stateDiagram-v2"
  | "classDiagram"
  | "block-beta"
  | "block";

const HEADER =
  /^(swimlane-beta|flowchart|graph|journey|sequenceDiagram|architecture-beta|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|erDiagram|stateDiagram-v2|stateDiagram|classDiagram-v2|classDiagram|block-beta|block)\b/;

/** The block's lines with their 1-based numbers: fences, front matter and comments removed. */
export function meaningfulLines(text: string): Array<{ line: number; text: string }> {
  const out: Array<{ line: number; text: string }> = [];
  let inFrontMatter = false;
  let seenContent = false;
  let inAccBlock = false;
  text.split(/\r?\n/).forEach((raw, index) => {
    const trimmed = raw.trim();
    if (/^```/.test(trimmed)) return;
    if (trimmed === "---" && (!seenContent || inFrontMatter)) {
      inFrontMatter = !inFrontMatter;
      return;
    }
    if (inFrontMatter) return;
    if (inAccBlock) {
      if (trimmed.includes("}")) inAccBlock = false;
      return;
    }
    const content = trimmed.replace(/%%.*$/, "").trim();
    if (!content) return;
    seenContent = true;
    if (/^accDescr\s*\{/.test(content) && !content.includes("}")) {
      inAccBlock = true;
      return;
    }
    out.push({ line: index + 1, text: content });
  });
  return out;
}

const HEADERS: ReadonlySet<string> = new Set<MermaidHeader>([
  "flowchart",
  "graph",
  "swimlane-beta",
  "journey",
  "sequenceDiagram",
  "architecture-beta",
  "C4Context",
  "C4Container",
  "C4Component",
  "C4Dynamic",
  "C4Deployment",
  "erDiagram",
  "stateDiagram",
  "stateDiagram-v2",
  "classDiagram",
  "block-beta",
  "block",
]);

/** The C4 headers. */
export const isC4Header = (header: MermaidHeader | null): boolean =>
  header !== null && header.startsWith("C4");

/** `stateDiagram` and `stateDiagram-v2`. */
export const isStateHeader = (header: MermaidHeader | null): boolean =>
  header === "stateDiagram" || header === "stateDiagram-v2";

/** `block-beta` and `block`. */
export const isBlockHeader = (header: MermaidHeader | null): boolean =>
  header === "block-beta" || header === "block";

function isMermaidHeader(value: string | undefined): value is MermaidHeader {
  return value !== undefined && HEADERS.has(value);
}

/** The header of the block's first meaningful line, or null when it is not a Mermaid header. */
export function readMermaidHeader(text: string): MermaidHeader | null {
  const first = meaningfulLines(text)[0];
  if (!first) return null;
  const found = HEADER.exec(first.text)?.[1];
  // `classDiagram-v2` is the same diagram drawn by a newer renderer.
  const header = found === "classDiagram-v2" ? "classDiagram" : found;
  return isMermaidHeader(header) ? header : null;
}
