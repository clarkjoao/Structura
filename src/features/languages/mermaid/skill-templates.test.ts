import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import "@/infrastructure/i18n";
import "@/features/elements/bootstrap";
import { validateMermaid } from "./validate";
import { parseMermaid } from "./parse";
import { MERMAID_GUIDE } from "./guide";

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
const ctx = { existingComponents: {}, existingConnections: {}, anchor: { x: 0, y: 0 } };

describe("the skill's view templates", () => {
  it("has the six views", () => {
    expect(blocks).toHaveLength(6);
  });

  it.each(blocks.map((block) => [block.split("\n")[0], block]))(
    "%s validates without problems and draws",
    (_header, block) => {
      // Information (a technology drawn as its catalog service) is not a problem.
      const problems = validateMermaid(block).filter((p) => p.severity !== "info");
      expect(problems.map((p) => [p.code, p.line, p.message])).toEqual([]);
      const result = parseMermaid(block, ctx);
      expect(result.components.length).toBeGreaterThanOrEqual(3);
    },
  );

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
