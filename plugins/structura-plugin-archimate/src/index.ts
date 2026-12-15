/**
 * Structura ArchiMate plugin — ArchiMate (The Open Group) in Structura:
 *
 * - Element pack (API 1.17): the ArchiMate element types, a category per layer (Strategy, Business,
 *   Application, Technology, Physical, Motivation, Implementation and migration), in the catalog,
 *   search and the assistant.
 * - Language (API 1.23, ADR-0015): import and export the Model Exchange File Format (XML), validate
 *   with coded problems, and a guide for agents.
 */
import type { StructuraPluginGlobal } from "./types/plugin.types";
import { archimateLanguage } from "./language";
import { setHostLayout } from "./layout";
import { ARCHIMATE_PACK } from "./pack";

declare global {
  interface Window {
    StructuraPlugin: StructuraPluginGlobal;
  }
}

window.StructuraPlugin.define({
  manifest: {
    id: "structura-plugin-archimate",
    name: "ArchiMate",
    version: "0.1.0",
    author: "Structura",
    description:
      "ArchiMate elements by layer, and import and export of the Open Group Model Exchange File Format (XML)",
    apiVersion: "^1.27",
    capabilities: ["languages:register", "canvas:elements"],
  },
  activate(api) {
    setHostLayout(api.layout);
    api.registerElementPack(ARCHIMATE_PACK);
    api.registerLanguage(archimateLanguage);
  },
});
