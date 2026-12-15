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
  contextLabel: { en: "Context", "pt-BR": "Contexto" },
  contextHint: {
    en: "Read the same JSON as a C4 view. The JSON is not changed; the canvas shows the view.",
    "pt-BR": "Leia o mesmo JSON como uma visão C4. O JSON não muda; o canvas mostra a visão.",
  },
  levelAll: { en: "Full", "pt-BR": "Completo" },
  levelContext: { en: "Context · C1", "pt-BR": "Contexto · C1" },
  levelContainer: { en: "Container · C2", "pt-BR": "Container · C2" },
  levelComponent: { en: "Component · C3", "pt-BR": "Componente · C3" },
  noViews: {
    en: "No C4 views yet: the JSON has no nodes a C4 view can read.",
    "pt-BR": "Sem visões C4 ainda: o JSON não tem nós que uma visão C4 leia.",
  },
  scope: { en: "Scope", "pt-BR": "Escopo" },
  viewNote: {
    en: "The canvas shows a view of this JSON. Edits on the canvas are not written back; edit the JSON and Apply.",
    "pt-BR":
      "O canvas mostra uma visão deste JSON. Edições no canvas não voltam para ele; edite o JSON e aplique.",
  },
  viewFlows: {
    en: "Switching view redraws the diagram without its flows. Undo reverts it.",
    "pt-BR": "Trocar a visão redesenha o diagrama sem os fluxos. Desfazer reverte.",
  },
  switched: {
    en: "{level}: {n} elements, {c} connections",
    "pt-BR": "{level}: {n} elementos, {c} conexões",
  },
  showing: { en: "Showing this JSON", "pt-BR": "Mostrando este JSON" },
  keptNote: {
    en: "The pane keeps the JSON you applied; edits on the canvas are not written back. Reload from diagram starts from the canvas.",
    "pt-BR":
      "O painel guarda o JSON que você aplicou; edições no canvas não voltam para ele. Recarregar do diagrama parte do canvas.",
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
  viewing: { en: "Viewing {level}", "pt-BR": "Vendo {level}" },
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
