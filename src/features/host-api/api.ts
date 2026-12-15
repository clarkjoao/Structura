import {
  METHOD_SCOPE,
  SCOPES,
  type BridgeError,
  type BridgeMethod,
  type HostParams,
  type HostResult,
  type Scope,
} from "./protocol";

/**
 * The host API (ADR-0018): the operations Structura offers whoever drives it — an external agent,
 * the in-app chat, an embedding page — with the scope check in one place. It knows no transport:
 * a transport carries `request(method, params)` to `call` or `answer` and the result back.
 */

/** A handler's failure, carried back to the caller with its code. */
export class HostRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** What the tab does for each method (`agent-bridge/handlers.ts`). */
export type HostHandlers = {
  [M in BridgeMethod]: (params: HostParams<M>) => Promise<HostResult<M>>;
};

/** Who is asking, and what they may do. */
export interface HostSession {
  scopes: ReadonlySet<Scope>;
}

export const sessionWith = (...scopes: Scope[]): HostSession => ({ scopes: new Set(scopes) });

/** Every scope: a pairing the user opened themselves, the in-app chat, tests. */
export const ALL_SCOPES: HostSession = sessionWith(...SCOPES);

export interface HostApi {
  /** Runs `method` for `session`; rejects with a `HostRequestError` (`forbidden` out of scope). */
  call<M extends BridgeMethod>(
    method: M,
    params: HostParams<M>,
    session: HostSession,
  ): Promise<HostResult<M>>;
  /** The same for a wire transport, with a failure as data: `{ result }` or `{ error }`. */
  answer(
    method: BridgeMethod,
    params: unknown,
    session: HostSession,
  ): Promise<{ result: unknown } | { error: BridgeError }>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export function createHostApi(handlers: HostHandlers): HostApi {
  async function call<M extends BridgeMethod>(
    method: M,
    params: HostParams<M>,
    session: HostSession,
  ): Promise<HostResult<M>> {
    const scope = METHOD_SCOPE[method];
    if (scope === undefined) {
      throw new HostRequestError("unknown_method", `Unknown method ${String(method)}.`);
    }
    // Before any handler: an out-of-scope call changes nothing and reads nothing.
    if (!session.scopes.has(scope)) {
      throw new HostRequestError(
        "forbidden",
        `This session cannot use ${method}: it needs the "${scope}" scope.`,
      );
    }
    return handlers[method](params);
  }

  async function answer(method: BridgeMethod, params: unknown, session: HostSession) {
    try {
      // The caller built `params` for `method`; each handler validates what it reads.
      const result = await call(method, (isRecord(params) ? params : {}) as never, session);
      return { result };
    } catch (error) {
      return {
        error: {
          code: error instanceof HostRequestError ? error.code : "failed",
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }

  return { call, answer };
}
