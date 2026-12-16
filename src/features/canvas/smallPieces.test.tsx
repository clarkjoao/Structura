import { fireEvent, render, screen } from "@testing-library/react";
import { createInstance } from "i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveKindTextWith } from "@/features/diagram-kinds/kindContext";
import { kvLegendMemory } from "@/features/viewer/host/kvLegendMemory";
import { createViewerI18n } from "@/features/viewer/i18n/viewerLocale";
import { appI18n, bindAppI18n } from "@/lib/i18n/appI18n";
import { InspectorRailToggle } from "./panels/ElementPanel/shell/InspectorRailToggle";
import { useCanvasPreferencesStore } from "./preferences";
import { requestReferencesTab } from "./selection-actions/requestReferencesTab";
import { useReferencesTabStore } from "./selection-actions/referencesTab.store";

describe("requestReferencesTab", () => {
  afterEach(() => {
    useReferencesTabStore.setState({ requestedFor: null });
    useCanvasPreferencesStore.getState().setElementPanelCollapsed(false);
  });

  it("unfolds a collapsed inspector and asks for the element's references", () => {
    useCanvasPreferencesStore.getState().setElementPanelCollapsed(true);
    requestReferencesTab("c1");
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(false);
    expect(useReferencesTabStore.getState().requestedFor).toBe("c1");
  });

  it("leaves an open inspector as it is", () => {
    requestReferencesTab("c2");
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(false);
    expect(useReferencesTabStore.getState().requestedFor).toBe("c2");
  });
});

describe("InspectorRailToggle", () => {
  afterEach(() => useCanvasPreferencesStore.getState().setElementPanelCollapsed(false));

  it("folds the inspector away and back", () => {
    render(<InspectorRailToggle />);
    fireEvent.click(screen.getByRole("button"));
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(true);
    fireEvent.click(screen.getByRole("button"));
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(false);
  });

  it("hands the column back when another panel holds it, instead of folding anything", () => {
    useCanvasPreferencesStore.getState().setElementPanelCollapsed(true);
    const onReclaim = vi.fn();
    render(<InspectorRailToggle displacedBy={{ onReclaim }} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onReclaim).toHaveBeenCalledTimes(1);
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(false);
  });
});

describe("resolveKindTextWith", () => {
  const t = (key: string) => `t:${key}`;

  it("translates a key and returns a plain string as it is", () => {
    expect(resolveKindTextWith(t, "en", { key: "a.b" })).toBe("t:a.b");
    expect(resolveKindTextWith(t, "en", { text: "Plain" })).toBe("Plain");
  });

  it("picks the locale's text, then English, then Portuguese, then nothing", () => {
    expect(resolveKindTextWith(t, "pt-BR", { text: { en: "E", "pt-BR": "P" } })).toBe("P");
    expect(resolveKindTextWith(t, "pt-BR", { text: { en: "E" } })).toBe("E");
    expect(resolveKindTextWith(t, "xx", { text: { "pt-BR": "P" } })).toBe("P");
    expect(resolveKindTextWith(t, "xx", { text: {} })).toBe("");
  });
});

describe("kvLegendMemory", () => {
  beforeEach(() => localStorage.clear());

  it("remembers the reader's choice per surface", () => {
    expect(kvLegendMemory.read("share")).toBeNull();
    kvLegendMemory.write("share", true);
    kvLegendMemory.write("embed", false);
    expect(kvLegendMemory.read("share")).toBe(true);
    expect(kvLegendMemory.read("embed")).toBe(false);
  });

  it("treats anything it did not write as no choice", () => {
    localStorage.setItem("structura.viewer.legend.share", "something-else");
    expect(kvLegendMemory.read("share")).toBeNull();
  });
});

describe("the viewer's i18n with no browser around it", () => {
  it("falls back to English when there is no navigator and no locale", () => {
    vi.stubGlobal("navigator", undefined);
    try {
      const instance = createViewerI18n();
      expect(instance.language).toBe("en");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("appI18n once bound", () => {
  it("reports the bound instance's language, its supported languages and its translations", async () => {
    const instance = createInstance();
    await instance.init({
      lng: "pt-BR",
      supportedLngs: ["en", "pt-BR"],
      resources: { "pt-BR": { translation: { hello: "Olá {{name}}" } } },
    });
    bindAppI18n(instance);
    expect(appI18n.language).toBe("pt-BR");
    expect(appI18n.supportedLanguages).toEqual(expect.arrayContaining(["en", "pt-BR"]));
    expect(appI18n.t("hello", { name: "Ana" })).toBe("Olá Ana");
    // A variable the caller did not pass stays as written.
    expect(appI18n.t("hello")).toBe("Olá {{name}}");
    expect(appI18n.hasResourceBundle("pt-BR", "translation")).toBe(true);
    expect(appI18n.getResource("pt-BR", "translation", "hello")).toBe("Olá {{name}}");
  });
});
