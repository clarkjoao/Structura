/** Where an embed's iframe comes from: one the page already has, or one made inside `container`. */
export interface FrameOptions {
  /** The page of the embed, e.g. `https://structur.dev/embed-editor.html` or your self-hosted one. */
  url: string;
  /** An iframe to drive, already in the page. Its `src` is left alone. */
  iframe?: HTMLIFrameElement;
  /** Where to create the iframe when `iframe` is not given. */
  container?: HTMLElement;
}

export interface MountedFrame {
  frame: HTMLIFrameElement;
  origin: string;
  /** Whether this client made the iframe (and so removes it when destroyed). */
  owned: boolean;
}

/** The iframe to drive and the origin to trust. Throws on a URL that is not absolute. */
export function mountFrame(options: FrameOptions, title: string): MountedFrame {
  let origin: string;
  try {
    origin = new URL(options.url).origin;
  } catch {
    throw new TypeError(`url must be an absolute URL, got "${options.url}".`);
  }
  if (origin === "null") throw new TypeError(`url "${options.url}" has no origin to talk to.`);
  if (options.iframe) return { frame: options.iframe, origin, owned: false };
  if (!options.container) throw new TypeError("Give an iframe or a container to put one in.");
  const frame = options.container.ownerDocument.createElement("iframe");
  frame.src = options.url;
  frame.title = title;
  frame.style.border = "0";
  frame.style.width = "100%";
  frame.style.height = "100%";
  options.container.appendChild(frame);
  return { frame, origin, owned: true };
}
