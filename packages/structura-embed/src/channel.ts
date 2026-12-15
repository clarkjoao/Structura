import { DestroyedError, TimeoutError } from "./errors.js";

/** The one thing the client needs of an iframe. */
export interface FrameLike {
  readonly contentWindow: Window | null;
}

export interface ChannelOptions {
  frame: FrameLike;
  /** The origin the embed is served from: where messages go, and the only one heard from. */
  origin: string;
  /** Where messages arrive (`window` by default). */
  listenOn?: Pick<Window, "addEventListener" | "removeEventListener">;
}

/**
 * `postMessage` to one embed frame, and only what that frame sends back from its own origin: a
 * message from another window or another origin is not the embed's.
 */
export class Channel {
  private readonly handlers = new Set<(data: unknown) => void>();
  private readonly listenOn: NonNullable<ChannelOptions["listenOn"]>;
  private readonly onMessage = (event: MessageEvent) => {
    const { frame, origin } = this.options;
    if (event.source === null || event.source !== frame.contentWindow) return;
    if (event.origin !== origin) return;
    for (const handler of [...this.handlers]) handler(event.data);
  };

  constructor(private readonly options: ChannelOptions) {
    this.listenOn = options.listenOn ?? window;
    this.listenOn.addEventListener("message", this.onMessage);
  }

  get origin(): string {
    return this.options.origin;
  }

  post(message: object): void {
    const target = this.options.frame.contentWindow;
    if (!target) throw new DestroyedError();
    target.postMessage(message, this.options.origin);
  }

  /** Listens to the embed's messages; returns what stops it. */
  on(handler: (data: unknown) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  dispose(): void {
    this.listenOn.removeEventListener("message", this.onMessage);
    this.handlers.clear();
  }
}

interface Pending {
  resolve: (value: never) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Requests that wait for an answer carrying their number, each with a deadline. */
export class Requests {
  private next = 0;
  private readonly pending = new Map<number, Pending>();

  /** Sends `send(requestId)` and resolves with what `settle(requestId, …)` hands over. */
  ask<T>(
    what: string,
    ms: number,
    hint: string | undefined,
    send: (id: number) => void,
  ): Promise<T> {
    const id = ++this.next;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new TimeoutError(what, ms, hint));
      }, ms);
      this.pending.set(id, { resolve: resolve as (value: never) => void, reject, timer });
      try {
        send(id);
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  resolve(id: number, value: unknown): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(id);
    entry.resolve(value as never);
  }

  reject(id: number, reason: unknown): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(id);
    entry.reject(reason);
  }

  rejectAll(reason: unknown): void {
    for (const id of [...this.pending.keys()]) this.reject(id, reason);
  }
}
