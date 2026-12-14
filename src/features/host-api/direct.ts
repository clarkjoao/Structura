import type { HostApi, HostSession } from "./api";
import type { BridgeMethod, HostParams, HostResult } from "./protocol";

/**
 * The in-process transport (ADR-0018): a function call. The in-app chat, tests and plugins ask
 * the host API through it, under the scopes the session was given.
 */
export interface DirectTransport {
  request<M extends BridgeMethod>(method: M, params: HostParams<M>): Promise<HostResult<M>>;
}

export function createDirectTransport(api: HostApi, session: HostSession): DirectTransport {
  return {
    request: (method, params) => api.call(method, params, session),
  };
}
