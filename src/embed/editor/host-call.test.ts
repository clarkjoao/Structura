import { describe, expect, it, vi } from "vitest";
import { createHostApi, type HostHandlers } from "@/features/host-api/api";
import { BRIDGE_METHODS } from "@/features/host-api/protocol";
import type { OriginGrant } from "@/features/viewer/embedMessageGuard";
import { serveHostCall } from "./host-call";
import { HOST_CALL, HOST_RESULT, type HostResultMessage } from "./protocol";

const self = { name: "embed" } as unknown as Window;
const parent = { name: "embedding page" } as unknown as Window;
const other = { name: "another frame" } as unknown as Window;
const DOCS = "https://docs.example.com";

function setup(grants: OriginGrant[]) {
  const ran: string[] = [];
  const handlers = Object.fromEntries(
    BRIDGE_METHODS.map((method) => [
      method,
      async () => {
        ran.push(method);
        return method === "diagrams.list" ? [{ id: "d1", name: "One" }] : {};
      },
    ]),
  ) as unknown as HostHandlers;
  const replies: Array<[HostResultMessage, string]> = [];
  const call = (
    method: string,
    over: Partial<{ source: Window | null; origin: string; data: unknown }> = {},
  ) =>
    serveHostCall({
      event: {
        source: parent,
        origin: DOCS,
        data: { type: HOST_CALL, requestId: 1, method, params: {} },
        ...over,
      },
      context: { self, parent },
      grants,
      hostApi: createHostApi(handlers),
      reply: (message, origin) => replies.push([message, origin]),
    });
  return { call, ran, replies };
}

describe("serving a host API call from the embedding page (ADR-0018)", () => {
  it("answers a read from an origin listed for it, to that origin only", async () => {
    const { call, replies } = setup([{ origin: DOCS, scopes: ["read"] }]);
    expect(await call("diagrams.list")).toBe(true);
    expect(replies).toEqual([
      [{ type: HOST_RESULT, requestId: 1, result: [{ id: "d1", name: "One" }] }, DOCS],
    ]);
  });

  it("answers forbidden to a read-only host that renders, and changes nothing (spec scenario)", async () => {
    const { call, replies, ran } = setup([{ origin: DOCS, scopes: ["read"] }]);
    await call("diagrams.render");
    expect(replies[0]![0]).toMatchObject({ requestId: 1, error: { code: "forbidden" } });
    expect(ran).toEqual([]);
  });

  it("lets a host with the draw scope render", async () => {
    const { call, ran } = setup([{ origin: DOCS, scopes: ["read", "draw"] }]);
    await call("diagrams.render");
    expect(ran).toEqual(["diagrams.render"]);
  });

  it("gives no answer to an origin that is not listed (spec scenario)", async () => {
    const { call, replies, ran } = setup([{ origin: DOCS, scopes: ["read", "draw"] }]);
    expect(await call("diagrams.list", { origin: "https://evil.example" })).toBe(false);
    expect(replies).toEqual([]);
    expect(ran).toEqual([]);
  });

  it("gives no answer when the build lists no origin: the host API is closed by default", async () => {
    const { call, replies } = setup([]);
    expect(await call("diagrams.list")).toBe(false);
    expect(replies).toEqual([]);
  });

  it("gives no answer to a window that is not the embedding page, whatever its origin", async () => {
    const { call, replies } = setup([{ origin: DOCS, scopes: ["read", "draw"] }]);
    expect(await call("diagrams.list", { source: other })).toBe(false);
    expect(await call("diagrams.list", { source: null })).toBe(false);
    expect(replies).toEqual([]);
  });

  it("gives no answer when the editor is not in a frame", async () => {
    const replies = vi.fn();
    const handled = await serveHostCall({
      event: {
        source: self,
        origin: DOCS,
        data: { type: HOST_CALL, requestId: 1, method: "diagrams.list", params: {} },
      },
      context: { self, parent: self },
      grants: [{ origin: DOCS, scopes: ["read"] }],
      hostApi: createHostApi(setup([]).call as never),
      reply: replies,
    });
    expect(handled).toBe(false);
    expect(replies).not.toHaveBeenCalled();
  });

  it("ignores what is not a host call, and answers an unknown method as one", async () => {
    const { call, replies } = setup([{ origin: DOCS, scopes: ["read"] }]);
    expect(await call("x", { data: { type: "STRUCTURA_THEME", theme: "dark" } })).toBe(false);
    expect(await call("x", { data: "nope" })).toBe(false);
    expect(await call("diagrams.delete")).toBe(true);
    expect(replies[0]![0]).toMatchObject({ error: { code: "unknown_method" } });
  });
});
