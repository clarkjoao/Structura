/**
 * Structura CALM plugin — FINOS CALM (Common Architecture Language Model) as a text language
 * (plugin API 1.23, ADR-0015): import a CALM architecture as a diagram (nodes, relationships,
 * containment, flows; placed by the host, `api.layout.place`), export a drawn diagram as CALM
 * JSON, validate with coded problems, and a guide for agents. A document pane edits the active
 * diagram as CALM beside the canvas.
 */
import type { StructuraPluginGlobal } from "./types/plugin.types";
import { calmLanguage } from "./language";
import { setHostLayout } from "./layout";
import { PANE_ID, createCalmPane } from "./pane";
import { setStorage } from "./remember";

declare global {
  interface Window {
    StructuraPlugin: StructuraPluginGlobal;
  }
}

window.StructuraPlugin.define({
  manifest: {
    id: "structura-plugin-calm",
    name: "CALM",
    version: "0.1.0",
    author: "Structura",
    description:
      "Import and export FINOS CALM architectures (nodes, relationships, flows) as a Structura diagram",
    apiVersion: "^1.27",
    capabilities: [
      "languages:register",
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
    api.registerLanguage(calmLanguage);
    // A pane beside the canvas, as opscr's: the diagram as CALM JSON, edited and applied back.
    api.registerPanel({
      id: PANE_ID,
      slot: "document-pane",
      title: "CALM",
      component: createCalmPane(api),
    });
  },
});
