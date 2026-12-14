import { describe, expect, it } from "vitest";
import { acceptsEmbedMessage, parseAllowedOrigins, parseOriginGrants } from "./embedMessageGuard";

const self = { name: "viewer" } as unknown as Window;
const parent = { name: "embedding page" } as unknown as Window;
const other = { name: "another frame" } as unknown as Window;

describe("acceptsEmbedMessage (audit D4)", () => {
  it("takes the embedding page's message from any origin by default", () => {
    const ctx = { self, parent, allowedOrigins: [] };
    expect(acceptsEmbedMessage({ source: parent, origin: "https://docs.example.com" }, ctx)).toBe(
      true,
    );
    expect(acceptsEmbedMessage({ source: parent, origin: "null" }, ctx)).toBe(true);
  });

  it("refuses anything that is not the embedding page", () => {
    const ctx = { self, parent, allowedOrigins: [] };
    expect(acceptsEmbedMessage({ source: other, origin: "https://docs.example.com" }, ctx)).toBe(
      false,
    );
    expect(acceptsEmbedMessage({ source: null, origin: "https://docs.example.com" }, ctx)).toBe(
      false,
    );
  });

  it("refuses everything when the viewer is not in a frame", () => {
    const ctx = { self, parent: self, allowedOrigins: [] };
    expect(acceptsEmbedMessage({ source: self, origin: "https://structur.dev" }, ctx)).toBe(false);
  });

  it("closes the origin when a build lists the allowed ones", () => {
    const ctx = { self, parent, allowedOrigins: ["https://docs.example.com"] };
    expect(acceptsEmbedMessage({ source: parent, origin: "https://docs.example.com" }, ctx)).toBe(
      true,
    );
    expect(acceptsEmbedMessage({ source: parent, origin: "https://evil.example" }, ctx)).toBe(
      false,
    );
    expect(acceptsEmbedMessage({ source: parent, origin: "null" }, ctx)).toBe(false);
  });
});

describe("parseAllowedOrigins", () => {
  it("splits, trims and drops trailing slashes and blanks", () => {
    expect(parseAllowedOrigins(undefined)).toEqual([]);
    expect(parseAllowedOrigins("")).toEqual([]);
    expect(parseAllowedOrigins(" https://a.example/ , ,https://b.example")).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });
});

describe("origins with scopes (ADR-0018)", () => {
  it("lets a bare origin read, and an origin with scopes do what they say (spec scenario)", () => {
    expect(
      parseOriginGrants(
        "https://docs.example.com, https://wiki.example.com=read+draw ,https://ci.example.com=read+draw+icons+screenshot",
      ),
    ).toEqual([
      { origin: "https://docs.example.com", scopes: ["read"] },
      { origin: "https://wiki.example.com", scopes: ["read", "draw"] },
      { origin: "https://ci.example.com", scopes: ["read", "draw", "icons", "screenshot"] },
    ]);
  });

  it("drops a scope that is not one, so a typo grants less (never more)", () => {
    expect(parseOriginGrants("https://a.example=read+admin+DRAW")).toEqual([
      { origin: "https://a.example", scopes: ["read"] },
    ]);
    expect(parseOriginGrants("https://a.example=")).toEqual([
      { origin: "https://a.example", scopes: [] },
    ]);
  });

  it("strips a trailing slash and ignores empty entries and no list", () => {
    expect(parseOriginGrants("https://a.example/=draw,, ,")).toEqual([
      { origin: "https://a.example", scopes: ["draw"] },
    ]);
    expect(parseOriginGrants(undefined)).toEqual([]);
    expect(parseOriginGrants("")).toEqual([]);
  });

  it("leaves the viewer asking only who may post: the origins, scopes stripped", () => {
    expect(parseAllowedOrigins("https://a.example=read+draw,https://b.example")).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });
});
