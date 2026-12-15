import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The recipes in docs/guides/ai-agents.md name a command, a config shape, tool names and variables.
// They stay true because this test reads them against the server itself (ADR-0019, group D).
const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(resolve(here, "..", path), "utf8");
const guide = read("../docs/guides/ai-agents.md");

describe("the agent recipes in docs/guides/ai-agents.md", () => {
  it("point at the bridge's real entry point", () => {
    const pkg = JSON.parse(read("package.json")) as { bin: Record<string, string> };
    expect(pkg.bin["structura-mcp"]).toBe("dist/index.js");
    expect(guide).toContain("mcp/dist/index.js");
  });

  it("show an OpenCode config that parses and runs that entry point with node", () => {
    const blocks = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1]);
    const parsed = blocks
      .map((block) => JSON.parse(block) as { mcp?: { servers?: Record<string, unknown> } })
      .find((block) => block.mcp?.servers?.structura);
    const server = parsed?.mcp?.servers?.structura as
      { type: string; command: string[]; environment: Record<string, string> } | undefined;
    expect(server?.type).toBe("local");
    expect(server?.command[0]).toBe("node");
    expect(server?.command[1]).toMatch(/mcp\/dist\/index\.js$/);
  });

  it("name only tools and variables the server has", () => {
    const tools = read("src/tools.ts");
    const named = new Set(guide.match(/structura_[a-z_]+/g) ?? []);
    for (const name of named) expect(tools, name).toContain(`"${name}"`);

    const entry = read("src/index.ts") + read("src/bridge.ts");
    for (const variable of new Set(guide.match(/STRUCTURA_[A-Z_]+/g) ?? [])) {
      expect(entry, variable).toContain(variable);
    }
  });
});
