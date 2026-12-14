import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import "@/features/elements/bootstrap";
import { catalogServiceForIcon } from "./catalog";

/**
 * The structura-architect skill tells agents which icons to write
 * (mcp/skills/structura-architect/references/icons.md, generated from the element packs). Every
 * icon it lists must resolve to that very service here, or an agent following the skill would
 * draw a plain box.
 */
describe("the skill's icon reference", () => {
  const file = path.resolve(
    __dirname,
    "../../../../mcp/skills/structura-architect/references/icons.md",
  );
  const icons = [
    ...fs
      .readFileSync(file, "utf8")
      .matchAll(/`((?:logos:aws-|logos:google-cloud-|logos:azure-|k8s:|oss:)([a-z0-9-]+))`/g),
  ];

  it("lists the catalogs", () => {
    expect(icons.length).toBeGreaterThan(200);
  });

  it("resolves every icon to its own service", () => {
    const wrong = icons
      .map(([, icon, id]) => [icon, id, catalogServiceForIcon(icon)?.serviceId] as const)
      .filter(([, id, resolved]) => resolved !== id)
      .map(([icon, , resolved]) => `${icon} → ${resolved ?? "nothing"}`);
    expect(wrong).toEqual([]);
  });
});
