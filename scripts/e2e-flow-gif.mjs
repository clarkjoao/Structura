#!/usr/bin/env node
/**
 * Real-browser check of the animated flow GIF export (export modal -> "Export GIF"):
 * seeds a diagram whose flow has a condition with two branches and nodes spread wide enough for the
 * framing to matter, exports the GIF, and checks the downloaded file: header, dimensions, frame
 * count and delays, that frames differ, that nothing is stretched (the diagram has the same
 * proportions in every frame) and that the canvas is back to idle afterwards. Frames are decoded
 * to PNG (python3 + Pillow, optional) so they can be looked at.
 *
 *   npx vite build && npx vite preview --port 4174 &
 *   PW_CHANNEL=chrome node scripts/e2e-flow-gif.mjs
 *   E2E_BASE_URL=http://localhost:5173 E2E_OUT=/tmp/gif-out node scripts/e2e-flow-gif.mjs
 *
 * Not wired into CI.
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:4174";
const OUT = process.env.E2E_OUT ?? "/tmp/structura-flow-gif";
const STORE_KEY = "structura_diagram-store";
const DIAGRAM_ID = "d-gif";
mkdirSync(OUT, { recursive: true });

const system = (id, name) => ({ id, name, description: "", parentId: null, type: "system" });
const conn = (id, sourceId, targetId, label) => ({ id, sourceId, targetId, label });
const step = (id, extra) => ({ id, type: "action", ...extra });

const components = [
  system("web", "Web app"),
  system("api", "API"),
  system("auth", "Auth"),
  system("db", "Database"),
  system("mail", "Mail"),
  system("far", "Far away"),
];
const connections = [
  conn("c1", "web", "api", "request"),
  conn("c2", "api", "auth", "check"),
  conn("c3", "api", "db", "read"),
  conn("c4", "api", "mail", "notify"),
  conn("c5", "mail", "far", "relay"),
];
const flow = {
  id: "f1",
  name: "Login",
  mermaid: "",
  diagramId: DIAGRAM_ID,
  entryStepId: "s1",
  steps: {
    s1: step("s1", { title: "Request", componentId: "web", connectionId: "c1", next: "s2" }),
    s2: step("s2", { title: "Check", componentId: "api", connectionId: "c2", next: "s3" }),
    s3: {
      id: "s3",
      type: "condition",
      title: "Valid?",
      conditionLabel: "Valid?",
      componentId: "auth",
      branches: [
        { label: "yes", nextId: "s4" },
        { label: "no", nextId: "s5" },
      ],
    },
    s4: step("s4", { title: "Read", componentId: "api", connectionId: "c3", next: "s6" }),
    s5: step("s5", { title: "Notify", componentId: "api", connectionId: "c4", next: "s7" }),
    s6: step("s6", { title: "Done", componentId: "db" }),
    s7: step("s7", { title: "Relay", componentId: "mail", connectionId: "c5" }),
  },
};
const layouts = {
  web: [0, 0],
  api: [400, 0],
  auth: [800, -200],
  db: [800, 200],
  mail: [800, 500],
  far: [1800, 900],
};

const now = new Date().toISOString();
const workspace = JSON.stringify({
  state: {
    diagrams: {
      [DIAGRAM_ID]: {
        id: DIAGRAM_ID,
        name: "Flow GIF",
        domain: "",
        level: "context",
        description: "",
        snapshot: {
          components: Object.fromEntries(components.map((c) => [c.id, c])),
          connections: Object.fromEntries(connections.map((c) => [c.id, c])),
          flows: { f1: flow },
          iconLibrary: {},
        },
        nodeLayouts: Object.fromEntries(
          Object.entries(layouts).map(([id, [x, y]]) => [id, { elementId: id, x, y }]),
        ),
        edgeLayouts: {},
        viewport: { x: 0, y: 0, zoom: 1 },
        versions: {},
        createdAt: now,
        updatedAt: now,
      },
    },
    folders: {},
    userTemplates: {},
    services: {},
    activeDiagramId: DIAGRAM_ID,
    past: [],
    future: [],
    _lastUndoRedoAt: 0,
  },
  version: 11,
});

const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
};

/** Walks the GIF blocks: header, logical screen, and every frame with its delay. */
function parseGif(buf) {
  const header = buf.subarray(0, 6).toString("latin1");
  const width = buf.readUInt16LE(6);
  const height = buf.readUInt16LE(8);
  const packed = buf[10];
  let pos = 13;
  if (packed & 0x80) pos += 3 * (1 << ((packed & 7) + 1));
  const frames = [];
  let delayCs = 0;
  let loop = false;
  const skipSub = () => {
    while (buf[pos] !== 0) pos += buf[pos] + 1;
    pos += 1;
  };
  while (pos < buf.length && buf[pos] !== 0x3b) {
    if (buf[pos] === 0x21) {
      const label = buf[pos + 1];
      if (label === 0xf9) delayCs = buf.readUInt16LE(pos + 4);
      if (label === 0xff) loop = true;
      pos += 2;
      skipSub();
    } else if (buf[pos] === 0x2c) {
      const flags = buf[pos + 9];
      frames.push({
        w: buf.readUInt16LE(pos + 5),
        h: buf.readUInt16LE(pos + 7),
        delayMs: delayCs * 10,
      });
      pos += 10;
      if (flags & 0x80) pos += 3 * (1 << ((flags & 7) + 1));
      pos += 1;
      skipSub();
    } else break;
  }
  return { header, width, height, frames, loop, trailer: buf[pos] === 0x3b };
}

const PY = `
import sys, json
from PIL import Image, ImageChops, ImageSequence
im = Image.open(sys.argv[1]); out = sys.argv[2]
res = []; prev = None
for i, fr in enumerate(ImageSequence.Iterator(im)):
    rgb = fr.convert("RGB"); rgb.save(f"{out}/frame-{i}.png")
    bbox = ImageChops.invert(rgb.convert("L")).getbbox()
    colors = len(rgb.getcolors(1 << 24) or [])
    diff = 0 if prev is None else sum(1 for p in ImageChops.difference(rgb, prev).convert("L").getdata() if p > 24)
    res.append({"bbox": bbox, "colors": colors, "diff": diff}); prev = rgb
print(json.dumps(res))
`;

const browser = await chromium.launch(
  process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {},
);
const context = await browser.newContext({
  viewport: { width: 1600, height: 900 },
  acceptDownloads: true,
});
const page = await context.newPage();
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
await page.addInitScript(
  ([key, value]) => {
    if (!sessionStorage.getItem("e2e:seeded")) {
      localStorage.setItem(key, value);
      sessionStorage.setItem("e2e:seeded", "1");
    }
  },
  [STORE_KEY, workspace],
);

let exitCode = 0;
try {
  await page.goto(`${BASE}/model/${DIAGRAM_ID}`);
  await page.waitForSelector(".react-flow__node", { timeout: 60000 });
  await page.locator('.react-flow__node[data-id="far"]').waitFor({ timeout: 30000 });
  const nodesBefore = await page.locator(".react-flow__node").count();
  const webBox = () => page.locator('.react-flow__node[data-id="web"]').boundingBox();
  const boxBefore = await webBox();

  // The export entry lives in the "more" menu of the top bar.
  await page
    .locator("button[aria-label]:has(svg.lucide-ellipsis), button:has(svg.lucide-more-horizontal)")
    .first()
    .click();
  await page.getByRole("menuitem", { name: /^(Export|Exportar)/ }).click();
  await page.getByTestId("export-flow-animation-button").waitFor({ timeout: 15000 });
  await page.screenshot({ path: join(OUT, "modal.png") });

  const started = Date.now();
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 180000 }),
    page.getByTestId("export-flow-animation-button").click(),
  ]);
  const file = join(OUT, "flow.gif");
  await download.saveAs(file);
  const elapsed = Date.now() - started;
  const buf = readFileSync(file);
  const gif = parseGif(buf);
  console.log(
    `file ${download.suggestedFilename()} ${buf.length} bytes, ${gif.width}x${gif.height}, ${gif.frames.length} frames, ${elapsed} ms`,
  );
  console.log(`delays(ms): ${gif.frames.map((f) => f.delayMs).join(",")}`);

  check("GIF89a header", gif.header === "GIF89a", gif.header);
  check("trailer present", gif.trailer);
  check("loops forever", gif.loop);
  check("7 frames (one per step)", gif.frames.length === 7, String(gif.frames.length));
  check(
    "every frame is full size",
    gif.frames.every((f) => f.w === gif.width && f.h === gif.height),
  );
  check("longer edge within 1280", Math.max(gif.width, gif.height) <= 1280);
  check(
    "last frame holds longest",
    gif.frames.at(-1).delayMs > gif.frames[0].delayMs,
    `${gif.frames.at(-1).delayMs} vs ${gif.frames[0].delayMs}`,
  );

  // Pixel analysis through Pillow (optional): a PNG per frame, differences, content proportions.
  try {
    const info = JSON.parse(execFileSync("python3", ["-I", "-c", PY, file, OUT]).toString());
    console.log(
      info.map((f, i) => `frame ${i}: bbox=${f.bbox} colors=${f.colors} diff=${f.diff}`).join("\n"),
    );
    check(
      "every frame differs from the previous one",
      info.slice(1).every((f) => f.diff > 50),
      info.map((f) => f.diff).join(","),
    );
    check(
      "frames are not blank",
      info.every((f) => f.bbox !== null),
    );
    // The layout is the same at every step, so the content box must keep its proportions.
    const ratios = info.map((f) => (f.bbox[2] - f.bbox[0]) / (f.bbox[3] - f.bbox[1]));
    const spread = Math.max(...ratios) - Math.min(...ratios);
    check(
      "content proportions stable across frames (no stretching)",
      spread < 0.05,
      `aspect spread ${spread.toFixed(3)}`,
    );
  } catch (error) {
    console.log(`skip pixel analysis (python3 + Pillow needed): ${error.message.split("\n")[0]}`);
  }

  await page.waitForTimeout(500);
  check(
    "modal closed after the download",
    (await page.getByTestId("export-flow-animation-button").count()) === 0,
  );
  check(
    "canvas nodes unchanged",
    (await page.locator(".react-flow__node").count()) === nodesBefore,
  );
  const boxAfter = await webBox();
  check(
    "the reader's pan and zoom are back",
    ["x", "y", "width", "height"].every((k) => Math.abs(boxAfter[k] - boxBefore[k]) < 1.5),
    `${JSON.stringify(boxBefore)} -> ${JSON.stringify(boxAfter)}`,
  );
  await page.screenshot({ path: join(OUT, "after.png") });
  writeFileSync(join(OUT, "problems.txt"), problems.join("\n"));
  check("no page errors", problems.length === 0, problems.slice(0, 3).join(" | "));
} catch (error) {
  console.error(error);
  exitCode = 1;
  await page.screenshot({ path: join(OUT, "failure.png") }).catch(() => {});
} finally {
  await browser.close();
}
console.log(
  exitCode
    ? "\naborted by an error"
    : failures.length
      ? `\n${failures.length} failed: ${failures.join(", ")}`
      : "\nall ok",
);
process.exit(exitCode || (failures.length ? 1 : 0));
