/** The embed answered a call with an error: `code` is the host API's (`forbidden`, `not_found`, `invalid`, …). */
export class HostError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "HostError";
    this.code = code;
  }
}

/**
 * Nothing answered in time. The embed stays silent for a page whose origin it does not list, so a
 * timeout on the first call usually means the build does not grant this page's origin.
 */
export class TimeoutError extends Error {
  constructor(what: string, ms: number, hint?: string) {
    super(`${what} did not answer within ${ms} ms.${hint ? ` ${hint}` : ""}`);
    this.name = "TimeoutError";
  }
}

/** The client was destroyed (or its frame went away) before the answer came. */
export class DestroyedError extends Error {
  constructor() {
    super("The embed client was destroyed.");
    this.name = "DestroyedError";
  }
}
