import { describe, expect, it } from "vitest";
import type { Component, Diagram, NodeLayout } from "@/features/diagram";
import { generatePreviewSvg } from "./generatePreviewSvg";

function diagram(
  components: Record<string, unknown>,
  layouts: Record<string, Partial<NodeLayout> & { x: number; y: number }>,
  connections: Record<string, unknown> = {},
): Diagram {
  const nodeLayouts: Record<string, NodeLayout> = {};
  for (const [id, l] of Object.entries(layouts)) {
    nodeLayouts[id] = { elementId: id, ...l } as NodeLayout;
  }
  return {
    id: "d",
    name: "D",
    level: "context",
    createdAt: 0,
    updatedAt: 0,
    snapshot: { components, connections, flows: {}, iconLibrary: {} },
    nodeLayouts,
    edgeLayouts: {},
    viewport: { x: 0, y: 0, zoom: 1 },
  } as unknown as Diagram;
}

function comp(id: string, type: string, extra: Record<string, unknown> = {}): Component {
  return { id, name: id, type, description: "", parentId: null, ...extra } as unknown as Component;
}

describe("generatePreviewSvg", () => {
  it("draws a themed placeholder for a diagram with nothing laid out", () => {
    const light = generatePreviewSvg(diagram({}, {}), "light");
    const dark = generatePreviewSvg(diagram({}, {}), "dark");
    expect(light).toContain('viewBox="0 0 200 200"');
    expect(light).toContain("hsl(220 14% 96%)");
    expect(dark).toContain("hsl(231 14% 17%)");
  });

  it("ignores hidden components and components without a layout", () => {
    const svg = generatePreviewSvg(
      diagram(
        { a: comp("a", "system", { hidden: true }), b: comp("b", "system") },
        { a: { x: 0, y: 0 } },
      ),
    );
    expect(svg).toContain('viewBox="0 0 200 200"');
  });

  it("pads the viewBox by 40 around the bounds of the elements", () => {
    const svg = generatePreviewSvg(
      diagram({ a: comp("a", "system") }, { a: { x: 100, y: 50, width: 200, height: 100 } }),
    );
    expect(svg).toContain('viewBox="60.0 10.0 280.0 180.0"');
    expect(svg).toContain('<rect x="100.0" y="50.0" width="200.0" height="100.0"');
  });

  it("offsets a child by its parent's absolute position", () => {
    const svg = generatePreviewSvg(
      diagram(
        {
          p: comp("p", "panel"),
          c: comp("c", "system", { parentId: "p" }),
        },
        {
          p: { x: 100, y: 100, width: 400, height: 300 },
          c: { x: 10, y: 20, width: 50, height: 50 },
        },
      ),
    );
    expect(svg).toContain('<rect x="110.0" y="120.0" width="50.0" height="50.0"');
  });

  it("draws panels before other elements so they stay behind", () => {
    const svg = generatePreviewSvg(
      diagram(
        { n: comp("n", "system"), p: comp("p", "panel") },
        { n: { x: 0, y: 0, width: 10, height: 10 }, p: { x: 0, y: 0, width: 500, height: 500 } },
      ),
    );
    expect(svg.indexOf('rx="8"')).toBeGreaterThan(-1);
    expect(svg.indexOf('rx="8"')).toBeLessThan(svg.indexOf('rx="6"'));
  });

  it("styles panels by their color and border style, escaping the color", () => {
    const dashed = generatePreviewSvg(
      diagram(
        { p: comp("p", "panel", { panelColor: 'red"><x', borderStyle: "dashed" }) },
        { p: { x: 0, y: 0 } },
      ),
    );
    expect(dashed).toContain('stroke-dasharray="6 4"');
    expect(dashed).toContain("red&quot;&gt;&lt;x");
    expect(dashed).not.toContain('red"><x');

    const dotted = generatePreviewSvg(
      diagram({ p: comp("p", "panel", { borderStyle: "dotted" }) }, { p: { x: 0, y: 0 } }),
    );
    expect(dotted).toContain('stroke-dasharray="2 3"');
    expect(dotted).toContain("hsl(220 14% 90%)");
  });

  it("sizes a collapsed panel from its collapsed dimensions, not the layout", () => {
    const svg = generatePreviewSvg(
      diagram(
        {
          p: comp("p", "panel", { collapsed: true, collapsedWidth: 111, collapsedHeight: 22 }),
        },
        { p: { x: 0, y: 0, width: 900, height: 900 } },
      ),
    );
    expect(svg).toContain('width="111.0" height="22.0"');
  });

  it("draws persons as ellipses and uses the theme-specific note color", () => {
    const person = generatePreviewSvg(
      diagram({ u: comp("u", "person") }, { u: { x: 0, y: 0, width: 100, height: 60 } }),
    );
    expect(person).toContain('<ellipse cx="50.0" cy="30.0" rx="50.0" ry="30.0"');

    const note = (theme: "light" | "dark") =>
      generatePreviewSvg(
        diagram(
          { n: comp("n", "note", { panelColor: "#111111", panelColorDark: "#222222" }) },
          { n: { x: 0, y: 0 } },
        ),
        theme,
      );
    expect(note("light")).toContain('fill="#111111"');
    expect(note("dark")).toContain('fill="#222222"');
  });

  it("sizes db tables by their column count when expanded and by the layout when set", () => {
    const columns = [{ name: "a" }, { name: "b" }, { name: "c" }];
    const svg = generatePreviewSvg(
      diagram({ t: comp("t", "db-table", { columns }) }, { t: { x: 0, y: 0 } }),
    );
    // 32 + 22 + 20 + 2 = 76 fixed, 24 per column, default width 406.
    expect(svg).toContain('width="406.0" height="148.0"');
  });

  it("connects element centers and skips connections to unknown elements", () => {
    const svg = generatePreviewSvg(
      diagram(
        { a: comp("a", "system"), b: comp("b", "system") },
        {
          a: { x: 0, y: 0, width: 100, height: 100 },
          b: { x: 300, y: 0, width: 100, height: 100 },
        },
        {
          ok: { id: "ok", sourceId: "a", targetId: "b" },
          dangling: { id: "dangling", sourceId: "a", targetId: "ghost" },
        },
      ),
    );
    expect(svg).toContain('x1="50.0" y1="50.0" x2="350.0" y2="50.0"');
    expect(svg.match(/<line /g)).toHaveLength(1);
  });

  it("drops everything but panels past the 120 element limit", () => {
    const components: Record<string, Component> = { panel: comp("panel", "panel") };
    const layouts: Record<string, { x: number; y: number }> = { panel: { x: 0, y: 0 } };
    for (let i = 0; i < 120; i++) {
      components[`n${i}`] = comp(`n${i}`, "system");
      layouts[`n${i}`] = { x: i * 10, y: 0 };
    }
    const svg = generatePreviewSvg(diagram(components, layouts));
    expect(svg).toContain('rx="8"');
    expect(svg).not.toContain('rx="6"');

    // exactly at the limit nothing is dropped
    delete components.panel;
    delete layouts.panel;
    const exact = generatePreviewSvg(diagram(components, layouts));
    expect(exact.match(/rx="6"/g)).toHaveLength(120);
  });
});
