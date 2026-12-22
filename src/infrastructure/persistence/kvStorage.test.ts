import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createZustandStorage,
  kvGetItem,
  kvKeys,
  kvRemoveItem,
  kvSessionGetItem,
  kvSessionSetItem,
  kvSetItem,
  readSecretItem,
  removeSecretItem,
  writeSecretItem,
} from "./kvStorage";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("kvStorage", () => {
  it("round-trips values and lists keys", () => {
    expect(kvSetItem("kv:a", "1")).toBe(true);
    expect(kvGetItem("kv:a")).toBe("1");
    expect(kvKeys()).toContain("kv:a");
    kvRemoveItem("kv:a");
    expect(kvGetItem("kv:a")).toBeNull();
  });

  it("returns false instead of throwing when the quota is exceeded", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(kvSetItem("kv:a", "1")).toBe(false);
  });

  it("degrades to empty reads and no-op removes when storage throws (private mode)", () => {
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(localStorage, "removeItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(kvGetItem("kv:a")).toBeNull();
    expect(() => kvRemoveItem("kv:a")).not.toThrow();
  });

  it("survives the storage object itself being unavailable", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    try {
      expect(kvGetItem("kv:a")).toBeNull();
      expect(kvSetItem("kv:a", "1")).toBe(false);
      expect(kvKeys()).toEqual([]);
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
    }
  });

  it("keeps session values separate from local ones", () => {
    kvSessionSetItem("kv:s", "x");
    expect(kvSessionGetItem("kv:s")).toBe("x");
    expect(kvGetItem("kv:s")).toBeNull();
  });

  it("a secret is written to the session and never to localStorage", () => {
    writeSecretItem("kv:token", "t");
    expect(readSecretItem("kv:token")).toBe("t");
    expect(kvSessionGetItem("kv:token")).toBe("t");
    expect(kvGetItem("kv:token")).toBeNull();
  });

  it("writing a secret removes a copy an earlier build left in localStorage", () => {
    kvSetItem("kv:token", "old");
    writeSecretItem("kv:token", "new");
    expect(kvGetItem("kv:token")).toBeNull();
    expect(readSecretItem("kv:token")).toBe("new");
  });

  it("reading a secret that is only in localStorage moves it to the session", () => {
    kvSetItem("kv:token", "legacy");
    expect(readSecretItem("kv:token")).toBe("legacy");
    expect(kvGetItem("kv:token")).toBeNull();
    expect(kvSessionGetItem("kv:token")).toBe("legacy");
  });

  it("removeSecretItem clears both places", () => {
    kvSetItem("kv:token", "legacy");
    writeSecretItem("kv:other", "x");
    removeSecretItem("kv:token");
    removeSecretItem("kv:other");
    expect(readSecretItem("kv:token")).toBeNull();
    expect(readSecretItem("kv:other")).toBeNull();
  });

  it("createZustandStorage reads, writes and removes through the guarded store", () => {
    const storage = createZustandStorage();
    storage.setItem("kv:z", "{}");
    expect(storage.getItem("kv:z")).toBe("{}");
    storage.removeItem("kv:z");
    expect(storage.getItem("kv:z")).toBeNull();
  });

  it("createZustandStorage setItem does not throw on quota errors", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => createZustandStorage().setItem("kv:z", "{}")).not.toThrow();
  });
});
