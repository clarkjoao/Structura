#!/usr/bin/env node
/**
 * End-to-end check of the flows a regression hurts most, in a real browser with a real mouse
 * (Cypress's synthetic drag cannot release a React Flow gesture, so it cannot see these):
 *
 *   - undo / redo: Ctrl+Z puts a moved node back, Ctrl+Shift+Z moves it again;
 *   - persistence: a moved node is still there after a reload;
 *   - drag to parent: dropping a node on a panel makes it the panel's child; a drag cannot take it
 *     out again (that is an explicit ungroup, Cmd/Ctrl+Shift+G), and the ungroup frees it;
 *   - alignment: align / distribute / tidy from the multi-select panel, across coordinate spaces
 *     (a child inside a panel against a node at the root), and undo of each.
 *
 *   npx vite build && npx vite preview --port 4173 &
 *   node scripts/e2e-critical-flows.mjs                    # Playwright's Chromium
 *   PW_CHANNEL=chrome node scripts/e2e-critical-flows.mjs  # the Chrome on this machine
 *   E2E_BASE_URL=http://localhost:5173 node scripts/e2e-critical-flows.mjs   # a dev server
 */
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:4173";
const STORE_KEY = "structura_diagram-store";

const component = (id, name, extra = {}) => ({
  id,
  name,
  description: "",
  parentId: null,
  type: "system",
  ...extra,
});
const panel = (id, name) => component(id, name, { type: "panel", panelKind: "default" });

/** A persisted workspace with one diagram. `layouts` are `[x, y, width?, height?]` by id. */
function seed(diagramId, components, layouts) {
  const now = new Date().toISOString();
  return JSON.stringify({
    state: {
      diagrams: {
        [diagramId]: {
          id: diagramId,
          name: "E2E",
          domain: "",
          level: "context",
          description: "",
          snapshot: {
            components: Object.fromEntries(components.map((c) => [c.id, c])),
            connections: {},
            flows: {},
            iconLibrary: {},
          },
          nodeLayouts: Object.fromEntries(
            Object.entries(layouts).map(([id, [x, y, width, height]]) => [
              id,
              { elementId: id, x, y, ...(width ? { width, height } : {}) },
            ]),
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
      activeDiagramId: diagramId,
      past: [],
      future: [],
      _lastUndoRedoAt: 0,
    },
    version: 11,
  });
}

const failures = [];
const problems = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` — ${detail}`}`);
  if (!ok) failures.push(name);
};

const browser = await chromium.launch(
  process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {},
);

/** A fresh browser context (empty storage) with the workspace seeded once, on the diagram. */
async function openDiagram(diagramId, workspace) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  // Seed once: a reload must show what the app saved, not the seed again.
  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("e2e:seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("e2e:seeded", "1");
      }
    },
    [STORE_KEY, workspace],
  );
  await page.goto(`${BASE}/model/${diagramId}`);
  return { page, context };
}

/** Everything the flows need from one open page. */
function toolkit(page, diagramId) {
  const node = (id) => page.locator(`.react-flow__node[data-id="${id}"]`);
  const waitForCanvas = async (first) => {
    await page.waitForSelector(".react-flow__node", { timeout: 60000 });
    await node(first).waitFor({ timeout: 30000 });
  };
  const centre = async (id) => {
    const box = await node(id).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  };
  const drag = async (id, to) => {
    const from = await centre(id);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const steps = 12;
    for (let i = 1; i <= steps; i += 1) {
      await page.mouse.move(
        from.x + ((to.x - from.x) * i) / steps,
        from.y + ((to.y - from.y) * i) / steps,
      );
    }
    await page.mouse.up();
    await page.waitForTimeout(300);
  };
  const position = async (id) => {
    const box = await node(id).boundingBox();
    return { x: Math.round(box.x), y: Math.round(box.y) };
  };
  const savedWorkspace = () =>
    page.evaluate(
      (key) =>
        new Promise((resolve) => {
          const fromLocal = () => resolve(localStorage.getItem(key));
          const open = indexedDB.open("structura-workspace");
          open.onerror = fromLocal;
          open.onsuccess = () => {
            const db = open.result;
            if (!db.objectStoreNames.contains("kv")) {
              db.close();
              return fromLocal();
            }
            const get = db.transaction("kv").objectStore("kv").get("diagram-store");
            get.onsuccess = () => {
              db.close();
              const value = get.result && get.result.value;
              typeof value === "string" ? resolve(value) : fromLocal();
            };
            get.onerror = () => {
              db.close();
              fromLocal();
            };
          };
        }),
      STORE_KEY,
    );
  const savedParentOf = async (id) => {
    const raw = await savedWorkspace();
    if (!raw) return undefined;
    const state = JSON.parse(raw).state;
    return state.diagrams[diagramId]?.snapshot.components[id]?.parentId ?? null;
  };
  /** Waits for the app's debounced save to land (1 s), then a little more. */
  const settle = () => page.waitForTimeout(2500);
  /** Selects the nodes (click, then shift-click the rest). */
  const select = async (...ids) => {
    await node(ids[0]).click();
    for (const id of ids.slice(1)) await node(id).click({ modifiers: ["Shift"] });
  };
  return {
    node,
    waitForCanvas,
    centre,
    drag,
    position,
    savedParentOf,
    savedWorkspace,
    settle,
    select,
  };
}

const near = (a, b, tolerance = 4) =>
  Math.abs(a.x - b.x) <= tolerance && Math.abs(a.y - b.y) <= tolerance;
const same = (values, tolerance = 2) => Math.max(...values) - Math.min(...values) <= tolerance;

// --- undo / redo, persistence, drag to parent --------------------------------------------------
async function basicFlows() {
  const id = "diag_e2e";
  const { page, context } = await openDiagram(
    id,
    seed(id, [component("cmp_a", "A"), component("cmp_x", "X"), panel("panel_p", "Panel")], {
      cmp_a: [100, 100],
      cmp_x: [100, 500],
      panel_p: [700, 150, 600, 500],
    }),
  );
  const t = toolkit(page, id);
  await t.waitForCanvas("cmp_a");

  const start = await t.position("cmp_a");
  await t.drag("cmp_a", { x: start.x + 340, y: start.y + 150 });
  const moved = await t.position("cmp_a");
  check("dragging moves the node", !near(moved, start), JSON.stringify({ start, moved }));

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(400);
  const undone = await t.position("cmp_a");
  check("undo puts the node back", near(undone, start), JSON.stringify({ start, undone }));

  await page.keyboard.press("ControlOrMeta+Shift+z");
  await page.waitForTimeout(400);
  const redone = await t.position("cmp_a");
  check("redo moves it again", near(redone, moved), JSON.stringify({ moved, redone }));

  await t.settle();
  await page.reload();
  await t.waitForCanvas("cmp_a");
  const afterReload = await t.position("cmp_a");
  check(
    "a moved node is where it was left after a reload",
    near(afterReload, moved),
    JSON.stringify({ moved, afterReload }),
  );

  check("X starts at the root", (await t.savedParentOf("cmp_x")) !== "panel_p");
  const target = await t.centre("panel_p");
  await t.drag("cmp_x", { x: target.x, y: target.y });
  await t.settle();
  const parented = await t.savedParentOf("cmp_x");
  check(
    "dropping a node on a panel makes it the panel's child",
    parented === "panel_p",
    String(parented),
  );

  // Leaving a group is never a drag: the child is held inside its panel while dragged.
  const child = await t.centre("cmp_x");
  await t.drag("cmp_x", { x: child.x - 650, y: child.y + 150 });
  await t.settle();
  const stillChild = await t.savedParentOf("cmp_x");
  check(
    "dragging a child out of its panel keeps its parent",
    stillChild === "panel_p",
    String(stillChild),
  );

  // It is an explicit ungroup (Cmd/Ctrl+Shift+G) that frees it.
  await t.node("cmp_x").click();
  await page.keyboard.press("ControlOrMeta+Shift+g");
  await t.settle();
  const freed = await t.savedParentOf("cmp_x");
  check("ungrouping the selected child frees it", freed === null, String(freed));
  await context.close();
}

// --- alignment ---------------------------------------------------------------------------------
async function alignmentFlows() {
  const id = "diag_align";
  const { page, context } = await openDiagram(
    id,
    seed(
      id,
      [
        component("n1", "N1"),
        component("n2", "N2"),
        component("n3", "N3"),
        panel("box", "Box"),
        component("kid", "Kid", { parentId: "box" }),
      ],
      {
        n1: [60, 80],
        n2: [380, 260],
        n3: [1000, 120],
        box: [300, 520, 500, 300],
        kid: [90, 100],
      },
    ),
  );
  const t = toolkit(page, id);
  await t.waitForCanvas("n1");
  const action = (label) => page.getByRole("button", { name: label, exact: true });
  const edges = async (ids) => Promise.all(ids.map((n) => t.node(n).boundingBox()));

  // A child in a panel and a root node: their layouts live in different coordinate spaces.
  // n2 sits within the panel's horizontal range, so the two can line up exactly.
  await t.select("n2", "kid");
  const before = { n2: await t.position("n2"), kid: await t.position("kid") };
  await action("Align left").click();
  await page.waitForTimeout(400);
  const leftEdges = (await edges(["n2", "kid"])).map((b) => b.x);
  check(
    "align left lines up a root node and a child of a panel on screen",
    same(leftEdges),
    JSON.stringify(leftEdges),
  );
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(400);
  check(
    "undo puts both back",
    near(await t.position("n2"), before.n2) && near(await t.position("kid"), before.kid),
  );

  // n1 is left of the panel: the child goes as far as its panel's edge, not outside it, and what
  // is drawn is what is saved.
  await t.select("n1", "kid");
  await action("Align left").click();
  await page.waitForTimeout(400);
  const [boxEdge, kidEdge] = (await edges(["box", "kid"])).map((b) => b.x);
  check(
    "a child aligned beyond its panel stops at the panel's edge",
    Math.abs(boxEdge - kidEdge) <= 2,
    JSON.stringify({ boxEdge, kidEdge }),
  );
  await t.settle();
  const kidX = JSON.parse(await t.savedWorkspace()).state.diagrams[id].nodeLayouts.kid.x;
  check("the saved layout of that child is inside the panel", kidX >= 0, String(kidX));
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(400);

  await t.select("n1", "n2");
  await action("Align top").click();
  await page.waitForTimeout(400);
  const tops = (await edges(["n1", "n2"])).map((b) => b.y);
  check("align top lines up the top edges", same(tops), JSON.stringify(tops));

  await t.select("n1", "n2", "n3");
  await action("Distribute horizontally").click();
  await page.waitForTimeout(400);
  const [b1, b2, b3] = await edges(["n1", "n2", "n3"]);
  const gapA = b2.x - (b1.x + b1.width);
  const gapB = b3.x - (b2.x + b2.width);
  check(
    "distribute horizontally makes the gaps equal",
    Math.abs(gapA - gapB) <= 2,
    JSON.stringify({ gapA, gapB }),
  );

  await t.select("n1", "n2", "n3");
  await action("Tidy into a row").click();
  await page.waitForTimeout(400);
  const [r1, r2, r3] = await edges(["n1", "n2", "n3"]);
  const rowGaps = [r2.x - (r1.x + r1.width), r3.x - (r2.x + r2.width)];
  check(
    "tidy into a row spaces the nodes evenly and in order",
    r1.x < r2.x && r2.x < r3.x && same(rowGaps),
    JSON.stringify(rowGaps),
  );
  await context.close();
}

try {
  await basicFlows();
  await alignmentFlows();
  check("no page errors", problems.length === 0, problems.join(" | "));
} catch (error) {
  failures.push(`crash: ${error.message}`);
  console.log(`FAIL crash — ${error.stack ?? error.message}`);
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.log(`\n${failures.length} failed`);
  process.exit(1);
}
console.log("\nall passed");
