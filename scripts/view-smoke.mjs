#!/usr/bin/env node
/**
 * Smoke test of the built `@structura/view` package (`npm run build:view` first), in a real browser:
 * what the unit tests cannot see — the bundle, the Shadow DOM, the host page beside it.
 *
 *   node scripts/view-smoke.mjs                 # Playwright's Chromium (CI installs it)
 *   PW_CHANNEL=chrome node scripts/view-smoke.mjs   # the Chrome already on this machine
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "../packages/structura-view");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };

const server = http.createServer((request, response) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(request.url, "http://x").pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    "content-type": TYPES[path.extname(file)] ?? "application/octet-stream",
  });
  fs.createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}`;

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` — ${detail}`}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch(
  process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {},
);
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
const problems = [];
page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error" && !/favicon|404/.test(message.text())) {
    problems.push(`console: ${message.text()}`);
  }
});

/** The nodes, selected nodes and the dark marker inside the viewer in `#view`, or in `host`. */
const inside = (selector, root = "#view") =>
  page.evaluate(
    ([sel, rootSel]) => {
      const shadow = document.querySelector(`${rootSel} > div`)?.shadowRoot;
      return shadow ? shadow.querySelectorAll(sel).length : -1;
    },
    [selector, root],
  );

try {
  await page.goto(`${base}/demo/index.html`);
  await page.waitForFunction(
    () => document.querySelector("#view > div")?.shadowRoot?.querySelector(".react-flow__node"),
    null,
    { timeout: 30_000 },
  );

  check(
    "draws nodes and edges",
    (await inside(".react-flow__node")) > 0 && (await inside(".react-flow__edge")) > 0,
  );

  const host = await page.evaluate(() => ({
    font: getComputedStyle(document.body).fontFamily,
    // Tailwind's preflight makes every button transparent: it must not reach the host page.
    button: getComputedStyle(document.querySelector("#theme")).backgroundColor,
  }));
  check(
    "the viewer's CSS does not reach the host page",
    host.button !== "rgba(0, 0, 0, 0)" && /Georgia/.test(host.font),
    JSON.stringify(host),
  );

  await page.evaluate(() => {
    const area = document.getElementById("json");
    const diagram = JSON.parse(area.value);
    Object.values(diagram.snapshot.components)[0].name = "EDITED-BY-SMOKE";
    area.value = JSON.stringify(diagram);
  });
  await page.click("#apply");
  await page.waitForFunction(() =>
    document.querySelector("#view > div").shadowRoot.textContent.includes("EDITED-BY-SMOKE"),
  );
  check("update({ diagram }) redraws", true);

  await page.fill("#json", '{"snapshot":{}}');
  await page.click("#apply");
  await page.waitForFunction(() =>
    document.querySelector("#view > div").shadowRoot.querySelector("[role=alert]"),
  );
  check(
    "an invalid diagram shows a message and calls onError",
    /onError: invalid-diagram/.test(await page.textContent("#log")),
  );
  await page.click("#reset");
  await page.waitForFunction(() =>
    document.querySelector("#view > div").shadowRoot.querySelector(".react-flow__node"),
  );
  check("a valid diagram recovers", true);

  await page.click("#theme");
  await page.waitForFunction(() =>
    document.querySelector("#view > div").shadowRoot.querySelector(".structura-view.dark"),
  );
  check(
    "theme: dark is set inside the shadow root, not on the page",
    await page.evaluate(() => !document.documentElement.classList.contains("dark")),
  );

  // Two viewers on one page do not share a selection.
  await page.evaluate(async (origin) => {
    const { mount } = await import(`${origin}/dist/mount.js`);
    const diagram = JSON.parse(document.getElementById("json").value);
    const second = document.createElement("div");
    second.id = "second";
    second.style.cssText = "height:400px;width:600px";
    document.body.append(second);
    mount(second, { diagram });
  }, base);
  await page.waitForFunction(() =>
    document.querySelector("#second > div")?.shadowRoot?.querySelector(".react-flow__node"),
  );
  const target = page.locator("#view .react-flow__node").first();
  await target.click({ force: true }).catch(() => {});
  await page.evaluate(() => {
    const node = document
      .querySelector("#view > div")
      .shadowRoot.querySelector(".react-flow__node");
    node.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  });
  await page.waitForTimeout(500);
  const first = await inside(".react-flow__node.selected, .react-flow__node[aria-selected=true]");
  const second = await inside(
    ".react-flow__node.selected, .react-flow__node[aria-selected=true]",
    "#second",
  );
  check(
    "two viewers on a page keep separate selections",
    second === 0 && first >= 1,
    `first=${first} second=${second}`,
  );

  // Typing in the host's own field must not be taken by the viewer's shortcuts.
  await page.fill("#json", "");
  await page.keyboard.type("hello / ? f", { delay: 10 });
  check(
    "typing in the host page's field reaches the field",
    (await page.inputValue("#json")) === "hello / ? f",
  );

  check(
    "no page errors or console errors",
    problems.length === 0,
    problems.slice(0, 3).join(" | "),
  );
} finally {
  await browser.close();
  server.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed: ${failures.join(", ")}`);
  process.exit(1);
}
console.log("\nview smoke: all checks passed");
