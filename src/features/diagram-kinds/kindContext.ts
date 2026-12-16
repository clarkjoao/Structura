import { hasElement } from "@/features/elements/element.registry";
import { generateId } from "@/features/diagram/utils/generate-id";
import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import type { KindCommandContext, KindContext, KindText } from "./kind.types";

/**
 * The kinds' context and text, given the translator to use. Nothing here reads a global i18n
 * instance: the viewer passes its own (ADR-0020), the editor passes the app's through
 * `./context`.
 */
export type KindTranslate = KindContext["t"];

/** The context a kind reads the world through (D2): never the store. */
export function kindContextWith(
  t: KindTranslate,
  diagram: Pick<DiagramModel, "direction" | "layoutSettings">,
): KindContext {
  return {
    t,
    isElementRegistered: (type) => hasElement(type),
    direction: diagram.direction ?? "LR",
    layoutSettings: diagram.layoutSettings,
    newId: (prefix) => generateId(prefix),
  };
}

export function kindCommandContextWith(
  t: KindTranslate,
  diagram: DiagramModel,
  selectedIds: readonly string[],
): KindCommandContext {
  return { ...kindContextWith(t, diagram), diagram, selectedIds };
}

/** Resolves a kind's display text in `locale`. */
export function resolveKindTextWith(
  t: KindTranslate,
  locale: string,
  text: KindText,
  values?: Record<string, string | number>,
): string {
  if ("key" in text) return t(text.key, values);
  const value = text.text;
  if (typeof value === "string") return value;
  return value[locale as "en" | "pt-BR"] ?? value.en ?? value["pt-BR"] ?? "";
}
