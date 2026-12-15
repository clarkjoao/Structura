import type { LanguageText } from "./types/plugin.types";

/** A problem's text in the languages the host speaks (the plugin's own translations). */
export const text = (en: string, ptBR: string): LanguageText => ({
  text: { en, "pt-BR": ptBR },
});

/** Substitutes `{name}` in a string. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}
