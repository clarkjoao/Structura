/**
 * The canvas hooks the agent bridge uses (ADR-0016): fit the diagram on screen into view, and
 * capture it as a PNG. The workspace registers them while its canvas is mounted; there is at most
 * one canvas.
 */

export interface CanvasHooks {
  /** Fit the whole diagram into view. */
  fit: () => void;
  /** A PNG of the whole diagram, whatever the user's pan and zoom. */
  capture: () => Promise<Blob>;
}

let current: CanvasHooks | null = null;
const listeners = new Set<() => void>();

export function setCanvasHooks(hooks: CanvasHooks | null): void {
  current = hooks;
  for (const listener of listeners) listener();
}

export function getCanvasHooks(): CanvasHooks | null {
  return current;
}

/** Resolves with the hooks once registered and `ready()` holds, or null after `ms`. */
export function waitForCanvas(ready: () => boolean, ms: number): Promise<CanvasHooks | null> {
  return new Promise((resolve) => {
    const check = () => {
      if (current && ready()) {
        cleanup();
        resolve(current);
      }
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve(null);
    }, ms);
    const interval = setInterval(check, 100);
    const cleanup = () => {
      clearTimeout(timer);
      clearInterval(interval);
      listeners.delete(check);
    };
    listeners.add(check);
    check();
  });
}
