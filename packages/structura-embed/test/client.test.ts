import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEditor,
  createViewer,
  HostError,
  TimeoutError,
  DestroyedError,
} from "../src/index.js";

const ORIGIN = "https://embed.example.com";
const URL_EDITOR = `${ORIGIN}/embed-editor.html`;

/** What the embed would post to the page, from its own window and origin. */
function fromEmbed(iframe: HTMLIFrameElement, data: unknown, origin = ORIGIN) {
  window.dispatchEvent(new MessageEvent("message", { data, origin, source: iframe.contentWindow }));
}

function setup() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const editor = createEditor({
    url: URL_EDITOR,
    container,
    timeoutMs: 1000,
    readyTimeoutMs: 5000,
  });
  const posted: Array<{ message: Record<string, unknown>; origin: string }> = [];
  vi.spyOn(editor.iframe.contentWindow!, "postMessage").mockImplementation(((
    message: unknown,
    origin: string,
  ) => {
    posted.push({ message: message as Record<string, unknown>, origin });
  }) as Window["postMessage"]);
  const ready = () => fromEmbed(editor.iframe, { type: "STRUCTURA_EDITOR_READY" });
  /** The next call the page posted, answered with `result` or `error`. */
  const answer = (reply: { result?: unknown; error?: { code: string; message: string } }) => {
    const call = posted.filter((p) => p.message["type"] === "STRUCTURA_HOST_CALL").at(-1)!;
    fromEmbed(editor.iframe, {
      type: "STRUCTURA_HOST_RESULT",
      requestId: call.message["requestId"],
      ...reply,
    });
    return call.message;
  };
  return { editor, container, posted, ready, answer };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("createEditor", () => {
  it("makes its iframe in the container, at the embed's url", () => {
    const { editor, container } = setup();
    expect(container.contains(editor.iframe)).toBe(true);
    expect(editor.iframe.src).toBe(URL_EDITOR);
    editor.destroy();
    expect(container.contains(editor.iframe)).toBe(false);
  });

  it("waits for the editor before it posts a call, then posts to the embed's origin only", async () => {
    const { editor, posted, ready, answer } = setup();
    const languages = editor.languages();
    await vi.advanceTimersByTimeAsync(0);
    expect(posted).toEqual([]);
    ready();
    await vi.advanceTimersByTimeAsync(0);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.origin).toBe(ORIGIN);
    expect(posted[0]!.message).toMatchObject({
      type: "STRUCTURA_HOST_CALL",
      method: "languages.list",
      params: {},
    });
    answer({ result: [{ id: "mermaid" }] });
    await expect(languages).resolves.toEqual([{ id: "mermaid" }]);
  });

  it("types each call by its method and sends only the options it was given", async () => {
    const { editor, ready, answer } = setup();
    ready();
    const render = editor.render("mermaid", "flowchart LR\n a --> b", { review: "propose" });
    await vi.advanceTimersByTimeAsync(0);
    expect(
      answer({
        result: {
          diagramId: "d1",
          diagramName: "x",
          added: { elements: 2, connections: 1, flows: 0 },
          problems: [],
          warnings: [],
        },
      }),
    ).toMatchObject({
      method: "diagrams.render",
      params: { language: "mermaid", text: "flowchart LR\n a --> b", review: "propose" },
    });
    expect((await render).added.elements).toBe(2);

    const validate = editor.validate("mermaid", "x");
    await vi.advanceTimersByTimeAsync(0);
    expect(
      answer({ result: { problems: [{ code: "MMD_X", severity: "error", message: "m" }] } })[
        "params"
      ],
    ).toEqual({
      language: "mermaid",
      text: "x",
    });
    expect((await validate)[0]!.code).toBe("MMD_X");
  });

  it("rejects with the embed's error, code included", async () => {
    const { editor, ready, answer } = setup();
    ready();
    const screenshot = editor.screenshot("d1");
    await vi.advanceTimersByTimeAsync(0);
    answer({
      error: { code: "forbidden", message: "diagrams.screenshot needs the screenshot scope." },
    });
    const error = await screenshot.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HostError);
    expect((error as HostError).code).toBe("forbidden");
  });

  it("turns a screenshot into a PNG blob", async () => {
    const { editor, ready, answer } = setup();
    ready();
    const shot = editor.screenshot("d1");
    await vi.advanceTimersByTimeAsync(0);
    answer({ result: { png: btoa("PNGDATA") } });
    const blob = await shot;
    expect(blob.type).toBe("image/png");
    expect(blob.size).toBe(7);
  });

  it("says why when nothing answers: the embed is silent to an origin it does not list", async () => {
    const { editor, ready } = setup();
    ready();
    const list = editor.list();
    const caught = list.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    const error = await caught;
    expect(error).toBeInstanceOf(TimeoutError);
    expect((error as Error).message).toContain("VITE_EMBED_ALLOWED_ORIGINS");
  });

  it("hears only its own frame, from its own origin", async () => {
    const { editor, ready, posted } = setup();
    ready();
    const list = editor.list();
    await vi.advanceTimersByTimeAsync(0);
    const requestId = posted[0]!.message["requestId"];
    const caught = list.catch((e: unknown) => e);
    // Another origin, and another window, answer with the same number: neither counts.
    fromEmbed(
      editor.iframe,
      { type: "STRUCTURA_HOST_RESULT", requestId, result: [] },
      "https://evil.example.com",
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "STRUCTURA_HOST_RESULT", requestId, result: [] },
        origin: ORIGIN,
        source: window,
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(await caught).toBeInstanceOf(TimeoutError);
  });

  it("applies changes and hears every snapshot", async () => {
    const { editor, ready, posted } = setup();
    ready();
    const heard: unknown[] = [];
    const stop = editor.onSnapshot((diagram) => heard.push(diagram));
    fromEmbed(editor.iframe, {
      type: "STRUCTURA_EDITOR_SNAPSHOT",
      diagram: { id: "d", components: [] },
    });
    expect(heard).toEqual([{ id: "d", components: [] }]);

    const applied = editor.apply({ add: [{ key: "a", type: "container", name: "A" }] });
    await vi.advanceTimersByTimeAsync(0);
    const sent = posted.at(-1)!.message;
    expect(sent).toMatchObject({
      type: "STRUCTURA_EDITOR_APPLY",
      changes: { add: [{ key: "a" }] },
    });
    fromEmbed(editor.iframe, {
      type: "STRUCTURA_EDITOR_APPLIED",
      requestId: sent["requestId"],
      result: { added: 1 },
      diagram: { id: "d", components: [{}] },
    });
    expect(await applied).toEqual({ result: { added: 1 }, diagram: { id: "d", components: [{}] } });

    stop();
    fromEmbed(editor.iframe, { type: "STRUCTURA_EDITOR_SNAPSHOT", diagram: { id: "later" } });
    expect(heard).toHaveLength(1);
  });

  it("sends the theme once ready, and when asked", async () => {
    const container = document.body.appendChild(document.createElement("div"));
    const editor = createEditor({ url: URL_EDITOR, container, theme: "dark" });
    const posted: unknown[] = [];
    vi.spyOn(editor.iframe.contentWindow!, "postMessage").mockImplementation(((m: unknown) => {
      posted.push(m);
    }) as Window["postMessage"]);
    fromEmbed(editor.iframe, { type: "STRUCTURA_EDITOR_READY" });
    editor.setTheme("light");
    expect(posted).toEqual([
      { type: "STRUCTURA_THEME", theme: "dark" },
      { type: "STRUCTURA_THEME", theme: "light" },
    ]);
  });

  it("fails its ready when the editor never announces itself", async () => {
    const { editor } = setup();
    const caught = editor.ready.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await caught).toBeInstanceOf(TimeoutError);
  });

  it("rejects what is waiting when destroyed, and refuses new calls", async () => {
    const { editor, ready } = setup();
    ready();
    const list = editor.list();
    const caught = list.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    editor.destroy();
    expect(await caught).toBeInstanceOf(DestroyedError);
    await expect(editor.list()).rejects.toBeInstanceOf(DestroyedError);
  });

  it("refuses a url that is not absolute, and a missing place for the iframe", () => {
    expect(() => createEditor({ url: "/embed-editor.html", container: document.body })).toThrow(
      TypeError,
    );
    expect(() => createEditor({ url: URL_EDITOR })).toThrow(/iframe or a container/);
  });

  it("drives an iframe the page already has, and leaves it in place", () => {
    const iframe = document.body.appendChild(document.createElement("iframe"));
    const editor = createEditor({ url: URL_EDITOR, iframe });
    expect(editor.iframe).toBe(iframe);
    editor.destroy();
    expect(document.body.contains(iframe)).toBe(true);
  });
});

describe("createViewer", () => {
  it("loads the diagram it was given when the viewer is ready, and settles on its answer", async () => {
    const container = document.body.appendChild(document.createElement("div"));
    const viewer = createViewer({ url: `${ORIGIN}/viewer`, container, diagram: { name: "D" } });
    const posted: Array<Record<string, unknown>> = [];
    vi.spyOn(viewer.iframe.contentWindow!, "postMessage").mockImplementation(((m: unknown) => {
      posted.push(m as Record<string, unknown>);
    }) as Window["postMessage"]);
    fromEmbed(viewer.iframe, { type: "STRUCTURA_READY" });
    await vi.advanceTimersByTimeAsync(0);
    expect(posted).toEqual([{ type: "STRUCTURA_LOAD", diagram: { name: "D" } }]);
    fromEmbed(viewer.iframe, { type: "STRUCTURA_LOADED", success: true });
    await vi.advanceTimersByTimeAsync(0);

    const second = viewer.load({ name: "bad" });
    const caught = second.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    fromEmbed(viewer.iframe, { type: "STRUCTURA_LOADED", success: false, error: "Not a diagram" });
    expect(((await caught) as Error).message).toBe("Not a diagram");
    viewer.destroy();
  });
});
