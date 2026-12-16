import { createInstance, type i18n as I18nInstance } from "i18next";
import en from "@/infrastructure/i18n/locales/en.json";
import ptBR from "@/infrastructure/i18n/locales/pt-BR.json";

/**
 * The viewer's own i18next instance (ADR-0020). It never reads or changes the host's i18n, the
 * app's language detector or its storage: the language is what the host passes. Both bundles
 * ship with the viewer, so a language change is synchronous and nothing is fetched.
 */
export type ViewerLocale = "en" | "pt-BR";

export const VIEWER_LOCALES: readonly ViewerLocale[] = ["en", "pt-BR"];

/** A host's language tag (`pt`, `pt-br`, `en-US`, …) as one the viewer ships; `en` when unknown. */
export function resolveViewerLocale(locale: string | undefined): ViewerLocale {
  const lower = (locale ?? "").toLowerCase();
  return lower.startsWith("pt") ? "pt-BR" : "en";
}

/** The language of the page the viewer sits in: the default of a host that passes none. */
export function pageLocale(): string | undefined {
  return typeof navigator === "undefined" ? undefined : navigator.language;
}

export function createViewerI18n(locale?: string): I18nInstance {
  const instance = createInstance();
  void instance.init({
    lng: resolveViewerLocale(locale ?? pageLocale()),
    fallbackLng: "en",
    supportedLngs: [...VIEWER_LOCALES],
    resources: { en: { translation: en }, "pt-BR": { translation: ptBR } },
    initAsync: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return instance;
}
