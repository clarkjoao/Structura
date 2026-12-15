/**
 * Structura ArchiMate plugin — ArchiMate (The Open Group) in Structura:
 *
 * - Element pack (API 1.17): the ArchiMate element types, a category per layer (Strategy, Business,
 *   Application, Technology, Physical, Motivation, Implementation and migration), in the catalog,
 *   search and the assistant.
 * - Document pane (API 1.4): the diagram as an exchange file beside the canvas, to read and edit,
 *   with settings for which view and layers are drawn.
 * - Language (API 1.23, ADR-0015): import and export the Model Exchange File Format (XML), validate
 *   with coded problems, and a guide for agents.
 */
import type { StructuraPluginGlobal } from "./types/plugin.types";
import { archimateLanguage } from "./language";
import { setHostLayout } from "./layout";
import { ARCHIMATE_PACK } from "./pack";
import { PANE_ID, createArchimatePane } from "./pane";
import { setStorage } from "./remember";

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
    capabilities: [
      "languages:register",
      "canvas:elements",
      "ui:panels",
      "diagram:read",
      "diagram:write",
      "events:diagram",
      "storage",
    ],
  },
  activate(api) {
    setHostLayout(api.layout);
    setStorage(api.storage);
    api.registerElementPack(ARCHIMATE_PACK);
    api.registerLanguage(archimateLanguage);
    // A pane beside the canvas, as CALM's and opscr's: the XML the plugin reads, with its settings.
    api.registerPanel({
      id: PANE_ID,
      slot: "document-pane",
      title: "ArchiMate",
      component: createArchimatePane(api),
    });
  },
});
