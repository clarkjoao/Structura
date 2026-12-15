import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Text languages are contributions (ADR-0015): the host knows no architecture language. A
 * language plugin's code and its language package stay in the plugin — opscr's projection
 * (`opscr-mapping`) lives in `plugins/structura-plugin-opscr/src/opscr-mapping`, and the VSCode
 * extension copies it from there. What the app offers a language is the plugin API
 * (`registerLanguage`, `api.layout`) and the embed's protocol.
 *
 * A new language plugin adds its name to LANGUAGE_PLUGINS below. Other plugins (element packs,
 * observability) are not languages and may be imported by host tests.
 */

const SRC = path.resolve(__dirname, "../..");

/** The language plugins, by folder and package name. A new language plugin adds itself here. */
const LANGUAGE_PLUGINS = ["structura-plugin-opscr", "structura-plugin-calm"] as const;

const FORBIDDEN: readonly RegExp[] = [
  // opscr: the private language, its package and its projection.
  /^opscr(?:\/.*)?$/,
  /opscr-mapping/,
  // FINOS CALM.
  /^@finos\/calm/,
  // The language plugins themselves, by relative path or package name.
  ...LANGUAGE_PLUGINS.map((name) => new RegExp(`(?:^|/)${name}(?:/|$)`)),
];

const IMPORT = /(?:from\s+|import\s*\(\s*|^\s*import\s+)["']([^"']+)["']/gm;

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

function forbiddenImports(source: string): string[] {
  return [...source.matchAll(IMPORT)]
    .map((match) => match[1])
    .filter((specifier) => FORBIDDEN.some((pattern) => pattern.test(specifier)));
}

describe("language plugins stay in their plugins", () => {
  it("src/ imports no language plugin and no language package", () => {
    const self = path.resolve(__filename);
    const offenders = sources(SRC)
      .filter((file) => path.resolve(file) !== self)
      .flatMap((file) =>
        forbiddenImports(fs.readFileSync(file, "utf8")).map(
          (specifier) => `${path.relative(SRC, file)} → ${specifier}`,
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("names the offending import", () => {
    expect(forbiddenImports('import { x } from "structura-plugin-calm";')).toEqual([
      "structura-plugin-calm",
    ]);
    expect(forbiddenImports('import type { V } from "opscr/core";')).toEqual(["opscr/core"]);
    expect(
      forbiddenImports('const m = await import("../../../plugins/structura-plugin-opscr/src/a");'),
    ).toEqual(["../../../plugins/structura-plugin-opscr/src/a"]);
    expect(
      forbiddenImports(
        'import { p } from "../../../plugins/structura-plugin-observability/src/pack";',
      ),
    ).toEqual([]);
    expect(forbiddenImports('import { a } from "@/features/plugins/io-registry";')).toEqual([]);
  });

  it("the opscr projection is not back in src/lib", () => {
    expect(fs.existsSync(path.join(SRC, "lib", "opscr-mapping"))).toBe(false);
  });
});
