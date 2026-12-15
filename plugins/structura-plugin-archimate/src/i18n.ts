export type Locale = "en" | "pt-BR";

const TEXT = {
  empty: {
    en: "Open a diagram to edit it as ArchiMate.",
    "pt-BR": "Abra um diagrama para editá-lo como ArchiMate.",
  },
  intro: {
    en: "The diagram as an ArchiMate exchange file (XML). Edit the XML and apply it, or reload it from the canvas.",
    "pt-BR":
      "O diagrama como arquivo de troca ArchiMate (XML). Edite o XML e aplique, ou recarregue a partir do canvas.",
  },
  inSync: { en: "In step with the diagram", "pt-BR": "Em sincronia com o diagrama" },
  showing: { en: "Showing this XML", "pt-BR": "Mostrando este XML" },
  edited: { en: "Edited, not applied", "pt-BR": "Editado, não aplicado" },
  problems: { en: "{n} problems", "pt-BR": "{n} problemas" },
  noProblems: { en: "No problems", "pt-BR": "Sem problemas" },
  elements: { en: "{n} elements", "pt-BR": "{n} elementos" },
  settings: { en: "Settings", "pt-BR": "Configurações" },
  settingsHint: {
    en: "What of the model the canvas draws. The XML is never changed.",
    "pt-BR": "O que do modelo o canvas desenha. O XML nunca é alterado.",
  },
  view: { en: "View", "pt-BR": "Visão" },
  viewFirst: { en: "First view (or everything)", "pt-BR": "Primeira visão (ou tudo)" },
  viewAll: { en: "All elements", "pt-BR": "Todos os elementos" },
  layers: { en: "Layers", "pt-BR": "Camadas" },
  viewNote: {
    en: "The canvas shows what this XML reads. Edits on the canvas are not written back; edit the XML and Apply.",
    "pt-BR":
      "O canvas mostra o que este XML lê. Edições no canvas não voltam para ele; edite o XML e aplique.",
  },
  reload: { en: "Reload from diagram", "pt-BR": "Recarregar do diagrama" },
  apply: { en: "Apply to diagram", "pt-BR": "Aplicar ao diagrama" },
  applyHint: {
    en: "Replaces the diagram's elements with what this XML draws, as one undo step.",
    "pt-BR":
      "Substitui os elementos do diagrama pelo que este XML desenha, em um passo de desfazer.",
  },
  applied: {
    en: "Applied: {n} elements, {c} relationships",
    "pt-BR": "Aplicado: {n} elementos, {c} relacionamentos",
  },
  nothing: {
    en: "Nothing to draw: no element passes the view and layers chosen.",
    "pt-BR": "Nada a desenhar: nenhum elemento passa pela visão e camadas escolhidas.",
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
