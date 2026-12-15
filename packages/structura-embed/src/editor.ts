import { Channel, Requests } from "./channel.js";
import { DestroyedError, HostError, TimeoutError } from "./errors.js";
import { mountFrame, type FrameOptions } from "./frame.js";
import type {
  BridgeDiagram,
  BridgeDiagramSummary,
  BridgeLanguage,
  BridgeMethod,
  BridgeProblem,
  BridgeRenderResult,
  HostParams,
  HostResult,
  ReviewMode,
} from "./host-api-protocol.js";

/**
 * The editable embed's wire (`embed-editor.html`), as the app speaks it. The names are the app's
 * (`src/embed/editor/protocol.ts`); the client keeps them to itself.
 */
const EDITOR_READY = "STRUCTURA_EDITOR_READY";
const EDITOR_SNAPSHOT = "STRUCTURA_EDITOR_SNAPSHOT";
const EDITOR_APPLY = "STRUCTURA_EDITOR_APPLY";
const EDITOR_APPLIED = "STRUCTURA_EDITOR_APPLIED";
const THEME = "STRUCTURA_THEME";
const HOST_CALL = "STRUCTURA_HOST_CALL";
const HOST_RESULT = "STRUCTURA_HOST_RESULT";

const NO_ANSWER_HINT =
  "The embed answers only a page whose origin its build lists (VITE_EMBED_ALLOWED_ORIGINS, origin=scope+scope).";

/** A diagram as plugin snapshots carry it: elements, connections, flows. Opaque to this client. */
export type DiagramSnapshot = Record<string, unknown>;
/** What `apply` takes: the plugin API's `applyChanges` shape (add, connect, update, remove, move…). */
export type DiagramChanges = Record<string, unknown>;
/** What `apply` answers: the plugin API's changes result. Opaque to this client. */
export type ApplyResult = Record<string, unknown>;

export interface EditorOptions extends FrameOptions {
  /** `light` or `dark`, sent once the editor is ready; `setTheme` changes it later. */
  theme?: "light" | "dark";
  /** How long a call waits for its answer. Default 30 000. */
  timeoutMs?: number;
  /** How long the editor may take to announce itself. Default 60 000. */
  readyTimeoutMs?: number;
  /** For tests: where messages arrive. */
  listenOn?: ConstructorParameters<typeof Channel>[0]["listenOn"];
}

export interface RenderOptions {
  /** An existing diagram to add to; the embed has one, so it is optional. */
  diagramId?: string;
  newDiagramName?: string;
  /** Read the text as a diagram kind (`guided`, `value-stream`, `context-map`) instead of a language. */
  kind?: string;
  /** `propose` leaves what is drawn marked with Keep and Discard for the user. */
  review?: ReviewMode;
}

/** The editable embed: its host API, typed, plus applying changes and hearing every edit. */
export interface Editor {
  /** The iframe the editor lives in. */
  readonly iframe: HTMLIFrameElement;
  /** Resolves when the editor is listening; rejects if it never announces itself. */
  readonly ready: Promise<void>;

  /** Any host API call, typed by method. The helpers below are this with the names filled in. */
  call<M extends BridgeMethod>(method: M, params: HostParams<M>): Promise<HostResult<M>>;

  languages(): Promise<BridgeLanguage[]>;
  guide(language: string): Promise<string>;
  validate(language: string, text: string, options?: { kind?: string }): Promise<BridgeProblem[]>;
  list(): Promise<BridgeDiagramSummary[]>;
  get(id: string, options?: { as?: string }): Promise<BridgeDiagram>;
  render(language: string, text: string, options?: RenderOptions): Promise<BridgeRenderResult>;
  export(id: string, language: string): Promise<string>;
  /** A PNG of the whole diagram, whatever the embed's pan and zoom. Needs the `screenshot` scope. */
  screenshot(id: string): Promise<Blob>;
  addIcon(name: string, svg: string): Promise<{ id: string; name: string; created: boolean }>;

  /** Changes the diagram with the plugin API's `applyChanges` shape. */
  apply(changes: DiagramChanges): Promise<{ result: ApplyResult; diagram: DiagramSnapshot | null }>;
  /** Hears every committed change (canvas edits, undo, applied changes). Returns what stops it. */
  onSnapshot(listener: (diagram: DiagramSnapshot) => void): () => void;
  setTheme(theme: "light" | "dark"): void;

  /** Stops listening, rejects what is waiting, and removes the iframe if this client made it. */
  destroy(): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function base64ToBlob(base64: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: "image/png" });
}

export function createEditor(options: EditorOptions): Editor {
  const { frame, origin, owned } = mountFrame(options, "Structura editor");
  const channel = new Channel({
    frame,
    origin,
    ...(options.listenOn ? { listenOn: options.listenOn } : {}),
  });
  const requests = new Requests();
  const timeoutMs = options.timeoutMs ?? 30_000;
  const readyTimeoutMs = options.readyTimeoutMs ?? 60_000;
  const snapshotListeners = new Set<(diagram: DiagramSnapshot) => void>();
  let destroyed = false;

  let markReady: () => void = () => undefined;
  let failReady: (reason: unknown) => void = () => undefined;
  const ready = new Promise<void>((resolve, reject) => {
    markReady = resolve;
    failReady = reject;
  });
  // A page that never looks at `ready` must not see an unhandled rejection from a dead editor.
  ready.catch(() => undefined);
  const readyTimer = setTimeout(
    () =>
      failReady(
        new TimeoutError("The editor", readyTimeoutMs, `Is ${origin} serving embed-editor.html?`),
      ),
    readyTimeoutMs,
  );

  channel.on((data) => {
    if (!isRecord(data) || typeof data["type"] !== "string") return;
    switch (data["type"]) {
      case EDITOR_READY:
        clearTimeout(readyTimer);
        if (options.theme) channel.post({ type: THEME, theme: options.theme });
        markReady();
        break;
      case EDITOR_SNAPSHOT:
        if (isRecord(data["diagram"])) {
          for (const listener of [...snapshotListeners]) listener(data["diagram"]);
        }
        break;
      case HOST_RESULT: {
        const id = data["requestId"];
        if (typeof id !== "number") break;
        const error = data["error"];
        if (isRecord(error)) {
          requests.reject(
            id,
            new HostError(String(error["code"] ?? "failed"), String(error["message"] ?? "")),
          );
        } else requests.resolve(id, data["result"]);
        break;
      }
      case EDITOR_APPLIED: {
        const id = data["requestId"];
        if (typeof id === "number") {
          requests.resolve(id, {
            result: isRecord(data["result"]) ? data["result"] : {},
            diagram: isRecord(data["diagram"]) ? data["diagram"] : null,
          });
        }
        break;
      }
    }
  });

  const alive = async (): Promise<void> => {
    if (destroyed) throw new DestroyedError();
    await ready;
    if (destroyed) throw new DestroyedError();
  };

  const call = async <M extends BridgeMethod>(
    method: M,
    params: HostParams<M>,
  ): Promise<HostResult<M>> => {
    await alive();
    return requests.ask<HostResult<M>>(method, timeoutMs, NO_ANSWER_HINT, (requestId) =>
      channel.post({ type: HOST_CALL, requestId, method, params }),
    );
  };

  return {
    iframe: frame,
    ready,
    call,
    languages: () => call("languages.list", {}),
    guide: async (language) => (await call("languages.guide", { language })).guide,
    validate: async (language, text, extra) =>
      (
        await call("languages.validate", {
          language,
          text,
          ...(extra?.kind ? { kind: extra.kind } : {}),
        })
      ).problems,
    list: () => call("diagrams.list", {}),
    get: (id, extra) => call("diagrams.get", { id, ...(extra?.as ? { as: extra.as } : {}) }),
    render: (language, text, extra = {}) =>
      call("diagrams.render", {
        language,
        text,
        ...(extra.diagramId ? { diagramId: extra.diagramId } : {}),
        ...(extra.newDiagramName ? { newDiagramName: extra.newDiagramName } : {}),
        ...(extra.kind ? { kind: extra.kind } : {}),
        ...(extra.review ? { review: extra.review } : {}),
      }),
    export: async (id, language) => (await call("diagrams.export", { id, language })).text,
    screenshot: async (id) => base64ToBlob((await call("diagrams.screenshot", { id })).png),
    addIcon: (name, svg) => call("icons.add", { name, svg }),
    apply: async (changes) => {
      await alive();
      return requests.ask(EDITOR_APPLY, timeoutMs, undefined, (requestId) =>
        channel.post({ type: EDITOR_APPLY, requestId, changes }),
      );
    },
    onSnapshot: (listener) => {
      snapshotListeners.add(listener);
      return () => snapshotListeners.delete(listener);
    },
    setTheme: (theme) => {
      if (!destroyed) channel.post({ type: THEME, theme });
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(readyTimer);
      failReady(new DestroyedError());
      requests.rejectAll(new DestroyedError());
      channel.dispose();
      snapshotListeners.clear();
      if (owned) frame.remove();
    },
  };
}
