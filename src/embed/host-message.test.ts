import { describe, expect, it } from "vitest";
import { acceptsHostMessage } from "./host-message";

const self = {} as Window;
const parent = {} as Window;
const stranger = {} as Window;

describe("acceptsHostMessage", () => {
  it("accepts the embedding page", () => {
    expect(
      acceptsHostMessage({ source: parent, origin: "https://docs.example" }, { self, parent }),
    ).toBe(true);
  });

  it("refuses another window, such as a sibling frame or an opener", () => {
    expect(
      acceptsHostMessage({ source: stranger, origin: "https://docs.example" }, { self, parent }),
    ).toBe(false);
  });

  it("refuses everything when the page is not framed", () => {
    expect(acceptsHostMessage({ source: self, origin: "" }, { self, parent: self })).toBe(false);
  });

  it("holds the embedding page to the listed origins when the build lists any", () => {
    const context = { self, parent, allowedOrigins: ["https://docs.example"] };
    expect(acceptsHostMessage({ source: parent, origin: "https://docs.example" }, context)).toBe(
      true,
    );
    expect(acceptsHostMessage({ source: parent, origin: "https://evil.example" }, context)).toBe(
      false,
    );
  });
});
