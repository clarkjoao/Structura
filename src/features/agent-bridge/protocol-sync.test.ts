import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parsePairing } from "./protocol";

/** ADR-0016: the server and the tab speak one file. Run `npm run sync-protocol` in mcp/. */
describe("agent bridge protocol", () => {
  it("is the same file in mcp/", () => {
    const here = fs.readFileSync(path.resolve(__dirname, "protocol.ts"), "utf8");
    const there = fs.readFileSync(path.resolve(__dirname, "../../../mcp/src/protocol.ts"), "utf8");
    expect(there).toBe(here);
  });

  it("parses only a loopback-shaped pairing", () => {
    expect(parsePairing("7341.abcdefghijklmnop")).toEqual({
      port: 7341,
      token: "abcdefghijklmnop",
    });
    expect(parsePairing("80.abcdefghijklmnop")).toBeNull();
    expect(parsePairing("7341.short")).toBeNull();
    expect(parsePairing("7341.evil.example.com")).toBeNull();
    expect(parsePairing(null)).toBeNull();
  });
});
