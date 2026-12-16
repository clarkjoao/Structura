import i18n from "@/infrastructure/i18n/i18n";
import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type { KindCommandContext, KindContext, KindText } from "./kind.types";
import { kindCommandContextWith, kindContextWith, resolveKindTextWith } from "./kindContext";

/** The editor's translator: the app's i18n instance. A viewer passes its own instead. */
const appTranslate: KindContext["t"] = (key, values) => i18n.t(key, values ?? {});

/** The context a kind reads the world through (D2): never the store. */
export function kindContextFor(
  diagram: Pick<DiagramModel, "direction" | "layoutSettings">,
): KindContext {
  return kindContextWith(appTranslate, diagram);
}

export function kindCommandContextFor(
  diagram: DiagramModel,
  selectedIds: readonly string[],
): KindCommandContext {
  return kindCommandContextWith(appTranslate, diagram, selectedIds);
}

/** Resolves a kind's display text in the app's active locale. */
export function resolveKindText(
  text: KindText,
  values?: Record<string, string | number>,
  locale: string = i18n.language,
): string {
  return resolveKindTextWith(appTranslate, locale, text, values);
}
