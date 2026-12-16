import postcss from "postcss";
import { describe, expect, it } from "vitest";
import shadowScope from "../tools/shadow-scope-postcss.mjs";

const run = async (css: string) =>
  (await postcss([shadowScope()]).process(css, { from: undefined })).css;

describe("the Shadow DOM scope for the viewer's CSS", () => {
  it("retargets the page-level selectors at the shadow host", async () => {
    const css = await run(
      ":root { --a: 1 } html { color: red } body { margin: 0 } :root[data-alt-held] .x { y: z }",
    );
    expect(css).toContain(":host { --a: 1 }");
    expect(css).toContain(":host { color: red }");
    expect(css).toContain(":host { margin: 0 }");
    expect(css).toContain(":host[data-alt-held] .x");
    expect(css).not.toMatch(/:root|html|body/);
  });

  it("leaves class names and nested uses alone, and keeps `.dark` a plain class", async () => {
    const css = await run(
      ".dark { --a: 2 } .html-view, .body-text, .dark .x { b: c } a > body { d: e }",
    );
    expect(css).toContain(".dark { --a: 2 }");
    expect(css).toContain(".html-view, .body-text, .dark .x");
    expect(css).toContain("a > :host");
  });

  it("handles a list of selectors", async () => {
    expect(await run("html, body { height: 100% }")).toContain(":host, :host { height: 100% }");
  });

  it("does not touch keyframe selectors", async () => {
    const css = await run("@keyframes spin { from { a: b } to { a: c } }");
    expect(css).toContain("from {");
    expect(css).toContain("to {");
  });

  it("drops web-font imports and keeps local ones", async () => {
    const css = await run(
      '@import url("https://fonts.googleapis.com/css2?family=Inter"); @import url("./local.css"); .a { b: c }',
    );
    expect(css).not.toContain("googleapis");
    expect(css).toContain("local.css");
    expect(css).toContain(".a");
  });
});
