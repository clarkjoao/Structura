import type { PluginElementPack } from "./types/plugin.types";
import { ELEMENT_TYPES, LAYERS, PLUGIN_ID, slugOf, type Motif } from "./exchange/elements";

/** Original line icons for ArchiMate's notation (not the specification's artwork). 24×24. */
const BODY: Record<Motif, string> = {
  actor: '<circle cx="12" cy="5" r="2.5"/><path d="M12 8v7M6 11h12M12 15l-4 6M12 15l4 6"/>',
  role: '<path d="M7 7h11a3 3 0 0 1 0 10H7"/><circle cx="7" cy="12" r="5"/>',
  collaboration: '<circle cx="9" cy="12" r="6"/><circle cx="15" cy="12" r="6"/>',
  interface: '<path d="M3 12h10"/><circle cx="17" cy="12" r="4"/>',
  process: '<path d="M3 9h12V5l6 7-6 7v-4H3z"/>',
  function: '<path d="M12 3l8 5v13l-8-4-8 4V8z"/>',
  interaction: '<path d="M11 4a8 8 0 0 0 0 16z"/><path d="M13 4a8 8 0 0 1 0 16z"/>',
  event: '<path d="M4 6h12a5 6 0 0 1 0 12H4a4 6 0 0 0 0-12z"/>',
  service: '<rect x="3" y="7" width="18" height="10" rx="5"/>',
  object: '<rect x="4" y="4" width="16" height="16"/><path d="M4 9h16"/>',
  component:
    '<rect x="7" y="4" width="13" height="16"/><rect x="3" y="8" width="8" height="3"/><rect x="3" y="14" width="8" height="3"/>',
  node: '<path d="M4 8h13v12H4zM4 8l4-4h13v12l-4 4"/><path d="M17 8l4-4"/>',
  device: '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>',
  software:
    '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16"/><circle cx="12" cy="12" r="2"/>',
  network:
    '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M8 6h8M7 8l4 8M17 8l-4 8"/>',
  path: '<path d="M3 12h4M10 12h4M17 12h4"/><path d="M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  artifact: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>',
  equipment:
    '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2 2M16.4 16.4l2 2M18.4 5.6l-2 2M7.6 16.4l-2 2"/>',
  facility: '<path d="M3 21V10l6 4v-4l6 4V6h3v15z"/>',
  material: '<path d="M8 4h8l5 8-5 8H8l-5-8z"/><path d="M8 12h8"/>',
  stakeholder: '<path d="M7 7h11a3 3 0 0 1 0 10H7"/><ellipse cx="7" cy="12" rx="3" ry="5"/>',
  driver:
    '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.5"/><path d="M12 5v14M5 12h14M7 7l10 10M17 7L7 17"/>',
  assessment: '<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5L20 20"/>',
  goal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  outcome:
    '<circle cx="11" cy="13" r="7"/><circle cx="11" cy="13" r="3"/><path d="M11 13l9-9M16 4h4v4"/>',
  principle: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 9v4M12 15.5v.5"/>',
  requirement: '<path d="M7 5h14l-4 14H3z"/>',
  constraint: '<path d="M7 5h14l-4 14H3z"/><path d="M10 5l-3.5 14"/>',
  meaning: '<path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.5-1A4.5 4.5 0 0 1 17 18z"/>',
  value: '<ellipse cx="12" cy="12" rx="9" ry="6"/>',
  resource:
    '<rect x="3" y="7" width="16" height="10" rx="1"/><path d="M19 10h2v4h-2M7 10v4M10 10v4"/>',
  capability: '<path d="M4 20v-4h4v-4h4V8h4V4h4"/>',
  valuestream: '<path d="M3 6h14l4 6-4 6H3l4-6z"/>',
  course: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12l7-7"/>',
  product: '<rect x="3" y="5" width="18" height="15"/><path d="M3 9h7V5"/>',
  contract: '<rect x="4" y="3" width="16" height="18"/><path d="M4 8h16M4 12h16M8 16h8"/>',
  representation: '<path d="M4 4h16v13c-3-2-5-2-8 0s-5 2-8 0z"/>',
  workpackage: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M8 12h8M13 9l3 3-3 3"/>',
  deliverable: '<path d="M4 4h16v13c-3-2-5-2-8 0s-5 2-8 0z"/><path d="M8 9h8"/>',
  plateau: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  gap: '<rect x="3" y="6" width="18" height="12" rx="6"/><path d="M3 10h18M3 14h18"/>',
  location:
    '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  grouping: '<path d="M3 7V5h7v2M3 7h18v12H3z" stroke-dasharray="3 2"/>',
};

const icon = (color: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const layerColor = new Map(LAYERS.map((layer) => [layer.id, layer.light]));

/** One icon per element type, in its layer's colour. */
const ICONS: Record<string, string> = Object.fromEntries(
  ELEMENT_TYPES.map((type) => [
    slugOf(type.xsi),
    icon(layerColor.get(type.layer) ?? "#6b7280", BODY[type.motif]),
  ]),
);

/** The ArchiMate family: a category per layer, a service per element type (`<plugin>/<slug>`). */
export const ARCHIMATE_PACK: PluginElementPack = {
  id: PLUGIN_ID,
  label: { en: "ArchiMate", "pt-BR": "ArchiMate" },
  primaryCategories: ["business", "application", "technology"],
  spotlightServices: ["business-actor", "application-component", "node"],
  categories: LAYERS.map((layer) => ({
    id: layer.id,
    label: { en: layer.en, "pt-BR": layer.ptBR },
    description: {
      en: `ArchiMate ${layer.en.toLowerCase()} elements.`,
      "pt-BR": `Elementos ArchiMate de ${layer.ptBR.toLowerCase()}.`,
    },
    accent: { light: layer.light, dark: layer.dark },
  })),
  services: ELEMENT_TYPES.map((type) => ({
    id: slugOf(type.xsi),
    name: type.name,
    category: type.layer,
    icon: slugOf(type.xsi),
    // `concepts` is the host's closed list ("queue", "database", …); these are only search words.
    searchKeys: ["archimate", type.layer, type.xsi],
  })),
  icons: ICONS,
};
