import { resolveLocalizedText } from "@/features/plugins/localized-text";
import type { LanguageText } from "./language.types";

/** A language's display text in the active locale: an i18n key, or the plugin's own text. */
export function resolveLanguageText(
  text: LanguageText,
  t: (key: string, values?: Record<string, string | number>) => string,
  locale: string,
): string {
  return "key" in text ? t(text.key, text.values) : resolveLocalizedText(text.text, locale);
}
