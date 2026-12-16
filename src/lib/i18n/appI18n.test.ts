import fs from "node:fs";
import path from "node:path";
import { createInstance } from "i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `appI18n` is how code that does not import the app's i18n (element descriptors, packs, the catalog
 * search) reaches it, so a viewer can leave the app's instance out (ADR-0020). It answers neutrally
 * until the app binds its instance, keeps the writes made before that, and the app's entry points
 * must import the instance before they register anything.
 */
describe("appI18n", () => {
  beforeEach(() => vi.resetModules());

  it("answers neutrally before the app binds: the key back, no bundles", async () => {
    const { appI18n } = await import("./appI18n");
    expect(appI18n.t("dbTable.unnamedTable")).toBe("dbTable.unnamedTable");
    expect(appI18n.hasResourceBundle("en", "translation")).toBe(false);
    expect(appI18n.supportedLanguages).toEqual([]);
  });

  it("applies, once bound, what was written before it was", async () => {
    const { appI18n, bindAppI18n } = await import("./appI18n");
    const loaded = vi.fn();
    appI18n.addResourceBundle("en", "translation", { packs: { hello: "Hi" } }, true, true);
    appI18n.on("loaded", loaded);

    const instance = createInstance();
    await instance.init({
      lng: "en",
      resources: { en: { translation: { base: "Base" } } },
      supportedLngs: ["en"],
    });
    bindAppI18n(instance);

    expect(appI18n.t("packs.hello")).toBe("Hi");
    expect(appI18n.t("base")).toBe("Base");
    expect(appI18n.supportedLanguages).toContain("en");
    instance.emit("loaded", { en: true });
    expect(loaded).toHaveBeenCalledTimes(1);
  });
});

describe("the app's entry points", () => {
  const ROOT = path.resolve(__dirname, "../../..");
  const ENTRIES = ["src/main.tsx", "src/embed/main.tsx", "src/embed/editor/main.tsx"];

  /** The position of the first import whose specifier ends with `suffix`, or -1. */
  const position = (source: string, suffix: string): number => {
    const match = new RegExp(`^import ["'][^"']*${suffix}["'];?$`, "m").exec(source);
    return match ? match.index : -1;
  };

  it.each(ENTRIES)("%s imports the app's i18n before it registers elements", (entry) => {
    const source = fs.readFileSync(path.join(ROOT, entry), "utf8");
    const i18n = position(source, "infrastructure/i18n/i18n");
    const bootstrap = position(source, "elements/bootstrap");
    expect(i18n, "the entry imports the app's i18n").toBeGreaterThanOrEqual(0);
    expect(bootstrap, "the entry imports the element bootstrap").toBeGreaterThanOrEqual(0);
    expect(i18n).toBeLessThan(bootstrap);
    // The locale check is set before the first registration it must see.
    expect(position(source, "elements/localeBundles")).toBeLessThan(bootstrap);
    expect(position(source, "elements/localeBundles")).toBeGreaterThanOrEqual(0);
  });
});
