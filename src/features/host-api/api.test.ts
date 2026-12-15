import { describe, expect, it, vi } from "vitest";
import { ALL_SCOPES, createHostApi, HostRequestError, sessionWith, type HostHandlers } from "./api";
import { createDirectTransport } from "./direct";
import { BRIDGE_METHODS, METHOD_SCOPE, SCOPES } from "./protocol";

/** Handlers that record that they ran. Their results are not what these tests are about. */
function handlers() {
  const run = vi.fn(async () => ({}) as never);
  const map = Object.fromEntries(BRIDGE_METHODS.map((method) => [method, run]));
  return { run, map: map as unknown as HostHandlers };
}

describe("the host API's scopes (ADR-0018)", () => {
  it("needs a scope for every method, and every scope is used", () => {
    expect(Object.keys(METHOD_SCOPE).sort()).toEqual([...BRIDGE_METHODS].sort());
    expect(new Set(Object.values(METHOD_SCOPE))).toEqual(new Set(SCOPES));
  });

  it("runs a method the session has the scope for, with its params", async () => {
    const { run, map } = handlers();
    const api = createHostApi(map);
    await api.call("diagrams.get", { id: "d1" }, sessionWith("read"));
    expect(run).toHaveBeenCalledWith({ id: "d1" });
  });

  it("fails with forbidden before any handler runs when the scope is missing (spec scenario)", async () => {
    const { run, map } = handlers();
    const api = createHostApi(map);
    await expect(
      api.call("diagrams.render", { language: "mermaid", text: "x" }, sessionWith("read")),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      api.call("icons.add", { name: "a", svg: "<svg/>" }, sessionWith("read", "draw")),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      api.call("diagrams.screenshot", { id: "d" }, sessionWith()),
    ).rejects.toBeInstanceOf(HostRequestError);
    expect(run).not.toHaveBeenCalled();
  });

  it("names the scope that is missing", async () => {
    const api = createHostApi(handlers().map);
    await expect(
      api.call("diagrams.render", { language: "mermaid", text: "x" }, sessionWith("read")),
    ).rejects.toThrow(/"draw" scope/);
  });

  it("lets every method through with every scope", async () => {
    const { run, map } = handlers();
    const api = createHostApi(map);
    for (const method of BRIDGE_METHODS) await api.call(method, {} as never, ALL_SCOPES);
    expect(run).toHaveBeenCalledTimes(BRIDGE_METHODS.length);
  });

  it("rejects a method it does not know", async () => {
    const api = createHostApi(handlers().map);
    await expect(
      api.call("diagrams.delete" as never, {} as never, ALL_SCOPES),
    ).rejects.toMatchObject({ code: "unknown_method" });
  });
});

describe("answering a wire transport", () => {
  it("carries a result, a coded failure and an out-of-scope call as data", async () => {
    const run = vi
      .fn()
      .mockResolvedValueOnce({ ok: 1 })
      .mockRejectedValueOnce(new HostRequestError("not_found", "No diagram."))
      .mockRejectedValueOnce(new Error("boom"));
    const api = createHostApi({
      ...handlers().map,
      "diagrams.get": run,
    });
    const read = sessionWith("read");
    expect(await api.answer("diagrams.get", { id: "a" }, read)).toEqual({ result: { ok: 1 } });
    expect(await api.answer("diagrams.get", { id: "b" }, read)).toEqual({
      error: { code: "not_found", message: "No diagram." },
    });
    expect(await api.answer("diagrams.get", { id: "c" }, read)).toEqual({
      error: { code: "failed", message: "boom" },
    });
    expect(await api.answer("diagrams.render", {}, read)).toMatchObject({
      error: { code: "forbidden" },
    });
  });

  it("hands a handler an empty object when the params are not one", async () => {
    const { run, map } = handlers();
    await createHostApi(map).answer("languages.list", "nope", ALL_SCOPES);
    expect(run).toHaveBeenCalledWith({});
  });
});

describe("the direct transport", () => {
  it("is a call under the session's scopes", async () => {
    const { run, map } = handlers();
    const transport = createDirectTransport(createHostApi(map), sessionWith("read"));
    await transport.request("languages.list", {});
    await expect(
      transport.request("diagrams.render", { language: "mermaid", text: "x" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
