import { afterEach, describe, expect, it } from "vitest";
import {
  clearAllPreviews,
  deletePreview,
  getPreview,
  pruneOrphanPreviews,
  setPreview,
} from "./previewCache";

describe("previewCache", () => {
  afterEach(() => {
    clearAllPreviews();
  });

  it("stores each diagram under its own key", () => {
    setPreview("a", "<svg>a</svg>");
    setPreview("b", "<svg>b</svg>");
    expect(getPreview("a")).toBe("<svg>a</svg>");
    expect(getPreview("b")).toBe("<svg>b</svg>");
    expect(localStorage.getItem("structura_diagram-preview:a")).not.toBeNull();
    expect(localStorage.getItem("structura_diagram-preview:b")).not.toBeNull();
  });

  it("stores a repetitive SVG in a fraction of its raw size", () => {
    const svg = `<svg>${'<rect x="10" y="20" width="120" height="48" fill="#fff"/>'.repeat(200)}</svg>`;
    setPreview("big", svg);
    const stored = localStorage.getItem("structura_diagram-preview:big") ?? "";
    expect(stored.length).toBeLessThan(svg.length / 3);
    expect(getPreview("big")).toBe(svg);
  });

  it("still reads a legacy raw SVG written before compression existed", () => {
    localStorage.setItem("structura_diagram-preview:old", "<svg>legacy</svg>");
    expect(getPreview("old")).toBe("<svg>legacy</svg>");
  });

  it("drops previews of diagrams that no longer exist, in both themes", () => {
    setPreview("keep", "<svg>k</svg>");
    setPreview("keep", "<svg>k</svg>", "dark");
    setPreview("gone", "<svg>g</svg>");
    setPreview("gone", "<svg>g</svg>", "dark");
    expect(pruneOrphanPreviews(new Set(["keep"]))).toBe(2);
    expect(getPreview("gone")).toBeNull();
    expect(getPreview("gone", "dark")).toBeNull();
    expect(getPreview("keep")).toBe("<svg>k</svg>");
    expect(getPreview("keep", "dark")).toBe("<svg>k</svg>");
  });

  it("keeps the dark variant under its own key and deletes both together", () => {
    setPreview("a", "<svg>light</svg>");
    setPreview("a", "<svg>dark</svg>", "dark");
    expect(getPreview("a")).toBe("<svg>light</svg>");
    expect(getPreview("a", "dark")).toBe("<svg>dark</svg>");
    deletePreview("a");
    expect(getPreview("a")).toBeNull();
    expect(getPreview("a", "dark")).toBeNull();
  });
});
