export type Locale = "en" | "pt-BR";

const TEXT = {
  title: { en: "CALM", "pt-BR": "CALM" },
  empty: {
    en: "Open a diagram to edit it as CALM.",
    "pt-BR": "Abra um diagrama para editá-lo como CALM.",
  },
  intro: {
    en: "The diagram as a FINOS CALM architecture. Edit the JSON and apply it, or reload it from the canvas.",
    "pt-BR":
      "O diagrama como uma arquitetura FINOS CALM. Edite o JSON e aplique, ou recarregue a partir do canvas.",
  },
  reload: { en: "Reload from diagram", "pt-BR": "Recarregar do diagrama" },
  apply: { en: "Apply to diagram", "pt-BR": "Aplicar ao diagrama" },
  applyHint: {
    en: "Replaces the diagram's elements with this CALM, as one undo step.",
    "pt-BR": "Substitui os elementos do diagrama por este CALM, em um passo de desfazer.",
  },
  flowsNote: {
    en: "This diagram has flows: Apply does not rewrite them.",
    "pt-BR": "Este diagrama tem fluxos: Aplicar não os reescreve.",
  },
  edited: { en: "Edited, not applied", "pt-BR": "Editado, não aplicado" },
  inSync: { en: "In step with the diagram", "pt-BR": "Em sincronia com o diagrama" },
  problems: { en: "{n} problems", "pt-BR": "{n} problemas" },
  noProblems: { en: "No problems", "pt-BR": "Sem problemas" },
  applied: {
    en: "Applied: {n} elements, {c} connections",
    "pt-BR": "Aplicado: {n} elementos, {c} conexões",
  },
  nothing: {
    en: "Nothing to apply: the text has no nodes.",
    "pt-BR": "Nada a aplicar: o texto não tem nós.",
  },
  failed: { en: "Could not apply: {reason}", "pt-BR": "Não foi possível aplicar: {reason}" },
} satisfies Record<string, Record<Locale, string>>;

export const localeOf = (value: string): Locale => (value === "pt-BR" ? "pt-BR" : "en");

export function t(
  key: keyof typeof TEXT,
  locale: Locale,
  vars: Record<string, string | number> = {},
): string {
  return TEXT[key][locale].replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
}
