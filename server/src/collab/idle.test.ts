import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RelayOptions } from "./relay.js";
import { makeState } from "./store/__fixtures__/merge.fixtures.js";
import { MemoryRoomStore } from "./store/memory.js";
import { FakeClient, hostRoom, joinRoom, makeRelay, patch, user } from "./testing/harness.js";

const SEED = makeState(
  { components: { c1: { id: "c1", name: "API" } } },
  { diagramId: "d1", diagramName: "Payments", level: "context" },
);

const TTL = 60_000;
const ROOM = "idle-room-0123456789abcdef";

describe("idle room TTL (fake timers)", () => {
  const stops: Array<() => Promise<void>> = [];

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(async () => {
    for (const stop of stops.splice(0)) await stop();
    vi.useRealTimers();
  });

  const setup = async (options: RelayOptions = {}) => {
    const store = new MemoryRoomStore();
    const relay = makeRelay(store, { roomIdleTtlMs: TTL, cursorFlushMs: 1_000, ...options });
    stops.push(async () => {
      await relay.stop();
      await store.close();
    });
    const { host } = await hostRoom(relay, ROOM, SEED);
    const guest = new FakeClient(user("guest"));
    await joinRoom(relay, ROOM, guest);
    return { relay, host, guest };
  };
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it("closes a room whose host is connected but silent, with idle_timeout", async () => {
    const { host, guest } = await setup();
    await advance(TTL + 5_000);
    expect(host.all("session:closed")).toEqual([
      { type: "session:closed", reason: "idle_timeout" },
    ]);
    expect(guest.all("session:closed")).toEqual([
      { type: "session:closed", reason: "idle_timeout" },
    ]);
    expect(host.closed).toMatchObject({ code: 1000 });
  });

  it("keeps a room open while anyone edits, and counts from the last activity", async () => {
    const { host, guest } = await setup();
    await advance(TTL - 10_000);
    patch(guest, { doc: { diagramName: "X" } }, 0);
    await advance(TTL - 10_000);
    expect(host.closed).toBeNull();
    guest.write({ type: "cursor", cursor: { x: 1, y: 1 }, activeElementId: null });
    await advance(TTL - 10_000);
    expect(host.closed).toBeNull();
    await advance(20_000);
    expect(host.all("session:closed")).toHaveLength(1);
  });

  it("does not treat heartbeat pings as activity", async () => {
    const { host } = await setup();
    for (let i = 0; i < 7; i++) {
      host.write({ type: "ping" });
      await advance(10_000);
    }
    expect(host.all("session:closed")).toHaveLength(1);
  });

  it("is disabled by 0", async () => {
    const { host } = await setup({ roomIdleTtlMs: 0 });
    await advance(10 * TTL);
    expect(host.closed).toBeNull();
  });
});
