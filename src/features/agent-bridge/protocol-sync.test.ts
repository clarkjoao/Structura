import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parsePairing } from "./protocol";
import { HOST_API_VERSION, hostApiCompatible, hostApiMajor } from "@/features/host-api/protocol";

/** ADR-0016: the server and the tab speak one file. Run `npm run sync-protocol` in mcp/. */
describe("agent bridge protocol", () => {
  it("is the same file in mcp/", () => {
    const here = fs.readFileSync(path.resolve(__dirname, "../host-api/protocol.ts"), "utf8");
    const there = fs.readFileSync(path.resolve(__dirname, "../../../mcp/src/protocol.ts"), "utf8");
    expect(there).toBe(here);
  });

  it("is the same file in packages/structura-embed (the SDK's typed client)", () => {
    const here = fs.readFileSync(path.resolve(__dirname, "../host-api/protocol.ts"), "utf8");
    const there = fs.readFileSync(
      path.resolve(__dirname, "../../../packages/structura-embed/src/host-api-protocol.ts"),
      "utf8",
    );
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

  it("compares the host API's major, and takes a peer that says nothing as 1.x", () => {
    expect(hostApiMajor(HOST_API_VERSION)).toBe(1);
    expect(hostApiCompatible("1.7.3")).toBe(true);
    expect(hostApiCompatible(undefined)).toBe(true);
    expect(hostApiCompatible("2.0.0")).toBe(false);
    expect(hostApiCompatible("1")).toBe(false);
    expect(hostApiCompatible("latest")).toBe(false);
  });
});
