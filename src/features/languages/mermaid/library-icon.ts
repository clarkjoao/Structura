import i18n from "@/infrastructure/i18n";
import type { ImportContext } from "@/features/plugins/plugin.types";

/**
 * `icon:<name>`: an icon of the user's icon library, by name (ADR-0017) — one an agent added with
 * `structura_add_icon`, or one the user uploaded.
 */
export function libraryIconName(icon: string | undefined): string | undefined {
  const match = /^icon:(.+)$/i.exec((icon ?? "").trim());
  return match?.[1]?.trim() || undefined;
}

/**
 * The library icon `icon:<name>` names, and a warning when the library has none by that name.
 * Without a library (validation has none) it resolves nothing and warns nothing.
 */
export function resolveLibraryIcon(
  name: string,
  ctx: Pick<ImportContext, "resolveIcon">,
): { iconId?: string; warning?: string } {
  if (!ctx.resolveIcon) return {};
  const iconId = ctx.resolveIcon(name);
  if (iconId) return { iconId };
  return { warning: i18n.t("languages.mermaid.iconUnknown", { name }) };
}
