import { describe, expect, it } from "vitest";
import en from "@/infrastructure/i18n/locales/en.json";
import ptBR from "@/infrastructure/i18n/locales/pt-BR.json";
import { CONNECTION_PRESETS } from "./presets";

const read = (tree: unknown, key: string): unknown =>
  key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      tree,
    );

/** Every key the connection modules hand to the UI, in both languages (the failure hints included). */
const KEYS = [
  ...CONNECTION_PRESETS.flatMap((p) => [
    p.label,
    p.description,
    ...(p.corsHint ? [p.corsHint] : []),
  ]),
  "llmChat.settings.preset.proxy.label",
  "llmChat.settings.preset.proxy.description",
  ...["cors", "auth", "network", "http"].map((k) => `llmChat.connection.kind.${k}`),
  ...[
    "cors",
    "auth",
    "network",
    "timeout",
    "http",
    "notFound",
    "noBaseUrl",
    "noModel",
    "badList",
    "badReply",
    "noToolSupport",
  ].map((k) => `llmChat.connection.hint.${k}`),
  ...["proxy", "unknown", "false"].map((k) => `llmChat.limited.reason.${k}`),
  ...["tools", "images"].flatMap((c) =>
    ["", "Yes", "No", "Unknown"].map((s) => `llmChat.capability.${c}${s}`),
  ),
];

describe("the strings of the connection modules exist in en and pt-BR", () => {
  it.each(KEYS)("%s", (key) => {
    expect(typeof read(en, key)).toBe("string");
    expect(typeof read(ptBR, key)).toBe("string");
  });

  it("every preset's CORS hint names what to change, in both languages", () => {
    expect(read(en, "llmChat.settings.preset.ollama.corsHint")).toContain("OLLAMA_ORIGINS");
    expect(read(ptBR, "llmChat.settings.preset.ollama.corsHint")).toContain("OLLAMA_ORIGINS");
  });
});
