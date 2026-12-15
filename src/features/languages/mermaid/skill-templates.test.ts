import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import "@/infrastructure/i18n";
import "@/features/elements/bootstrap";
import { validateMermaid } from "./validate";
import { parseMermaid } from "./parse";
import { MERMAID_GUIDE } from "./guide";
import { parseMermaid as parseGuidedMermaid } from "@/features/diagram-kinds/guided/guided.mermaid.parse";

/**
 * The structura-architect skill's view templates (mcp/skills/structura-architect/references/
 * views.md) are what agents copy. Each must validate cleanly and draw what it promises.
 */
const file = path.resolve(
  __dirname,
  "../../../../mcp/skills/structura-architect/references/views.md",
);
const blocks = [...fs.readFileSync(file, "utf8").matchAll(/```mermaid\n([\s\S]*?)```/g)].map(
  (match) => match[1],
);
/** Templates rendered with `kind: "guided"`: the guided kind reads them, not the language. */
const isGuided = (block: string) => /^(swimlane-beta|journey)\b/.test(block);
const ctx = { existingComponents: {}, existingConnections: {}, anchor: { x: 0, y: 0 } };

describe("the skill's view templates", () => {
  it("has the eight views", () => {
    expect(blocks).toHaveLength(8);
  });

  it.each(blocks.filter((block) => !isGuided(block)).map((b) => [b.split("\n")[0], b]))(
    "%s validates without problems and draws",
    (_header, block) => {
      // Information (a technology drawn as its catalog service) is not a problem.
      const problems = validateMermaid(block).filter((p) => p.severity !== "info");
      expect(problems.map((p) => [p.code, p.line, p.message])).toEqual([]);
      const result = parseMermaid(block, ctx);
      expect(result.components.length).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(blocks.filter(isGuided).map((b) => [b.split("\n")[0], b]))(
    "%s reads as a guided journey with lanes and phases",
    (_header, block) => {
      const outline = parseGuidedMermaid(block);
      expect(outline.errors).toEqual([]);
      expect(outline.lanes.length).toBeGreaterThanOrEqual(2);
      expect(outline.nodeCount).toBeGreaterThanOrEqual(5);
      expect(JSON.stringify(outline.items)).toContain('"phase":"Payment"');
    },
  );

  it("the context map draws bounded contexts, the quanta template quanta", () => {
    const typed = (header: string) =>
      parseMermaid(
        blocks.find((block) => block.startsWith(header) && /bounded context|quantum/.test(block))!,
        ctx,
      )
        .components.filter((c) => c.boundaryType)
        .map((c) => c.boundaryType);
    expect(typed("C4Container")).toEqual([
      "bounded-context",
      "bounded-context",
      "bounded-context",
      "bounded-context",
    ]);
    expect(typed("architecture-beta")).toEqual(["quantum", "quantum", "quantum"]);
  });

  it("the context map relates each pair of contexts once, upstream to downstream", () => {
    const map = blocks.find((block) => /bounded context/.test(block))!;
    const rels = [...map.matchAll(/Rel\((\w+),\s*(\w+)/g)].map(([, from, to]) => [from!, to!]);
    const pairs = rels.map(([a, b]) => [a, b].sort().join("|"));
    expect(new Set(pairs).size).toBe(pairs.length);
    // No cycle: every context can be put in an order the relations follow.
    const remaining = new Map(rels.map(([a]) => [a, 0]));
    for (const [, b] of rels) remaining.set(b, (remaining.get(b) ?? 0) + 1);
    const queue = [...remaining].filter(([, n]) => n === 0).map(([k]) => k);
    let seen = 0;
    while (queue.length > 0) {
      const next = queue.shift()!;
      seen += 1;
      for (const [a, b] of rels) {
        if (a !== next) continue;
        remaining.set(b, remaining.get(b)! - 1);
        if (remaining.get(b) === 0) queue.push(b);
      }
    }
    expect(seen).toBe(remaining.size);
  });

  it("the deployment template uses only catalog services", () => {
    const deployment = blocks.find((block) => block.startsWith("architecture-beta"))!;
    const services = parseMermaid(deployment, ctx).components.filter((c) => c.type !== "panel");
    expect(services.filter((c) => !c.cloudServiceId).map((c) => c.name)).toEqual([]);
  });
});

describe("the Mermaid guide's examples", () => {
  const examples = [...MERMAID_GUIDE.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((m) => m[1]);

  it.each(examples.map((block) => [block.split("\n")[0], block]))(
    "%s validates without problems",
    (_header, block) => {
      const problems = validateMermaid(block).filter((p) => p.severity !== "info");
      expect(problems.map((p) => [p.code, p.line])).toEqual([]);
    },
  );
});
