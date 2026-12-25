import { describe, expect, it } from "vitest";
import { originAllowed } from "./index.js";

describe("originAllowed", () => {
  it("lets any origin in when no allowlist is set", () => {
    expect(originAllowed("https://evil.example")).toBe(true);
    expect(originAllowed("https://evil.example", [])).toBe(true);
  });

  it("admits only listed origins once an allowlist is set", () => {
    const allowed = ["https://app.example"];
    expect(originAllowed("https://app.example", allowed)).toBe(true);
    expect(originAllowed("https://evil.example", allowed)).toBe(false);
  });

  it("lets clients that send no Origin through, as native tools do", () => {
    expect(originAllowed(undefined, ["https://app.example"])).toBe(true);
  });
});
