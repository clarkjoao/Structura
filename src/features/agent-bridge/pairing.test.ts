import { afterEach, describe, expect, it } from "vitest";
import { kvSessionGetItem, kvSessionRemoveItem } from "@/infrastructure/persistence/kvStorage";
import { forgetPairing, takePairing } from "./pairing";

const TOKEN = "abcdefghijklmnop0123";
const open = (search: string) => window.history.replaceState(null, "", `/workspace${search}`);

afterEach(() => {
  kvSessionRemoveItem("structura:agent-pairing");
  open("");
});

describe("the tab's pairing (ADR-0016 amendment)", () => {
  it("takes the link's pairing, removes it from the address bar, and keeps it for a reload", () => {
    open(`?agent=7341.${TOKEN}&x=1`);
    expect(takePairing()).toEqual({ port: 7341, token: TOKEN });
    expect(window.location.search).toBe("?x=1");
    // The reload, or the second run of a React effect: no parameter any more, same pairing.
    expect(takePairing()).toEqual({ port: 7341, token: TOKEN });
  });

  it("lets a link opened again replace what the tab kept", () => {
    open(`?agent=7341.${TOKEN}`);
    takePairing();
    const other = "qrstuvwxyz98765432";
    open(`?agent=7342.${other}`);
    expect(takePairing()).toEqual({ port: 7342, token: other });
    expect(takePairing()).toEqual({ port: 7342, token: other });
  });

  it("keeps nothing from a malformed link", () => {
    open("?agent=80.short");
    expect(takePairing()).toBeNull();
    expect(kvSessionGetItem("structura:agent-pairing")).toBeNull();
  });

  it("forgets the pairing when told to", () => {
    open(`?agent=7341.${TOKEN}`);
    takePairing();
    forgetPairing();
    expect(takePairing()).toBeNull();
  });
});
