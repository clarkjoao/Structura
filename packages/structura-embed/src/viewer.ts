import { Channel, Requests } from "./channel.js";
import { DestroyedError, TimeoutError } from "./errors.js";
import { mountFrame, type FrameOptions } from "./frame.js";

const READY = "STRUCTURA_READY";
const LOAD = "STRUCTURA_LOAD";
const LOADED = "STRUCTURA_LOADED";

export interface ViewerOptions extends FrameOptions {
  /** A diagram as **Export → JSON** writes it, loaded as soon as the viewer is ready. */
  diagram?: unknown;
  /** How long a load waits for the viewer's answer. Default 30 000. */
  timeoutMs?: number;
  /** How long the viewer may take to announce itself. Default 60 000. */
  readyTimeoutMs?: number;
  /** For tests: where messages arrive. */
  listenOn?: ConstructorParameters<typeof Channel>[0]["listenOn"];
}

/** The read-only viewer (`/viewer`): it draws a diagram it is handed and never writes anything. */
export interface Viewer {
  readonly iframe: HTMLIFrameElement;
  /** Resolves when the viewer is listening. */
  readonly ready: Promise<void>;
  /** Draws a diagram (as **Export → JSON** writes it); rejects with the viewer's message if it is not one. */
  load(diagram: unknown): Promise<void>;
  destroy(): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function createViewer(options: ViewerOptions): Viewer {
  const { frame, origin, owned } = mountFrame(options, "Structura viewer");
  const channel = new Channel({
    frame,
    origin,
    ...(options.listenOn ? { listenOn: options.listenOn } : {}),
  });
  const requests = new Requests();
  const timeoutMs = options.timeoutMs ?? 30_000;
  const readyTimeoutMs = options.readyTimeoutMs ?? 60_000;
  let destroyed = false;
  let pendingId: number | null = null;

  let markReady: () => void = () => undefined;
  let failReady: (reason: unknown) => void = () => undefined;
  const ready = new Promise<void>((resolve, reject) => {
    markReady = resolve;
    failReady = reject;
  });
  ready.catch(() => undefined);
  const readyTimer = setTimeout(
    () =>
      failReady(new TimeoutError("The viewer", readyTimeoutMs, `Is ${origin} serving /viewer?`)),
    readyTimeoutMs,
  );

  const load = async (diagram: unknown): Promise<void> => {
    if (destroyed) throw new DestroyedError();
    await ready;
    if (destroyed) throw new DestroyedError();
    await requests.ask<void>("The viewer", timeoutMs, undefined, (requestId) => {
      pendingId = requestId;
      channel.post({ type: LOAD, diagram });
    });
  };

  channel.on((data) => {
    if (!isRecord(data)) return;
    if (data["type"] === READY) {
      clearTimeout(readyTimer);
      markReady();
      if (options.diagram !== undefined) void load(options.diagram).catch(() => undefined);
    } else if (data["type"] === LOADED && pendingId !== null) {
      const id = pendingId;
      pendingId = null;
      if (data["success"] === true) requests.resolve(id, undefined);
      else
        requests.reject(
          id,
          new Error(String(data["error"] ?? "The viewer could not load the diagram.")),
        );
    }
  });

  return {
    iframe: frame,
    ready,
    load,
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(readyTimer);
      failReady(new DestroyedError());
      requests.rejectAll(new DestroyedError());
      channel.dispose();
      if (owned) frame.remove();
    },
  };
}
