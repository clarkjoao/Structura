import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { KindText } from "./kind.types";
import { resolveKindTextWith } from "./kindContext";

/** Resolves a kind's text with the translator in scope: a viewer's own, or the app's. */
export function useKindText(): (
  text: KindText,
  values?: Record<string, string | number>,
) => string {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return useCallback(
    (text, values) =>
      resolveKindTextWith((key, params) => t(key, params ?? {}), language, text, values),
    [t, language],
  );
}
