import type { i18n as I18nInstance } from "i18next";

/**
 * The app's i18n, reached without importing it. Element descriptors, packs and the catalog
 * search use the app's translator to name things the editor creates and searches; a viewer
 * embedded in another site draws with none of that and must not pull in the app's instance, its
 * language detector or its storage (ADR-0020). So they read this facade: the app binds its
 * instance once, when it starts (`infrastructure/i18n/i18n.ts`), and until then — and in a viewer,
 * always — it answers neutrally (the key back, no bundles). Writes made before the app binds are
 * kept and applied when it does.
 */
export interface AppI18n {
  readonly language: string;
  readonly supportedLanguages: readonly string[];
  t(key: string, options?: Record<string, unknown>): string;
  hasResourceBundle(language: string, namespace: string): boolean;
  getResource(language: string, namespace: string, key: string): unknown;
  addResourceBundle(
    language: string,
    namespace: string,
    resources: Record<string, unknown>,
    deep: boolean,
    overwrite: boolean,
  ): void;
  on(event: "loaded", listener: (loaded: Record<string, unknown>) => void): void;
}

let bound: I18nInstance | null = null;
const pendingWrites: Array<(instance: I18nInstance) => void> = [];

/** Binds the app's instance; replays what was written before it existed. */
export function bindAppI18n(instance: I18nInstance): void {
  bound = instance;
  for (const write of pendingWrites.splice(0)) write(instance);
}

function whenBound(write: (instance: I18nInstance) => void): void {
  if (bound) write(bound);
  else pendingWrites.push(write);
}

export const appI18n: AppI18n = {
  get language() {
    return bound?.language ?? "en";
  },
  get supportedLanguages() {
    const supported = bound?.options.supportedLngs;
    return Array.isArray(supported) ? supported : [];
  },
  t: (key, options) => (bound ? bound.t(key, options ?? {}) : key),
  hasResourceBundle: (language, namespace) =>
    bound?.hasResourceBundle(language, namespace) ?? false,
  getResource: (language, namespace, key) => bound?.getResource(language, namespace, key),
  addResourceBundle: (language, namespace, resources, deep, overwrite) =>
    whenBound((instance) =>
      instance.addResourceBundle(language, namespace, resources, deep, overwrite),
    ),
  on: (event, listener) => whenBound((instance) => instance.on(event, listener)),
};
