/**
 * Structura opscr plugin — opscr architecture-as-code manifests in Structura.
 *
 * - Language (API 1.23): import one `*.opscr.yaml` file as a technical diagram (placed by the
 *   host, `api.layout.place`), export a drawn diagram as opscr YAML, validate with opscr's
 *   diagnostics as coded problems, and the opscr-architect skill as the agents' guide.
 * - Document pane (API 1.4): bind the active diagram to a folder of manifests, edit them
 *   beside the canvas, and the diagram follows as you type.
 * - Workspace importer (API 1.14): set a whole folder up from the workspace home.
 * - Workspace exporter: save a bound folder's current diagram state as opscr manifests.
 *
 * Build: npm link opscr && npm run build
 */
import type { StructuraPluginGlobal } from "./types/plugin.types";
import { opscrLanguage } from "./language";
import { createOpscrPane } from "./pane/OpscrPane";
import { createChatContext } from "./chat-context";
import { createWorkspaceImport, PANE_ID } from "./workspace-import";
import { setHostLayout } from "./layout";

declare global {
  interface Window {
    StructuraPlugin: StructuraPluginGlobal;
  }
}

window.StructuraPlugin.define({
  manifest: {
    id: "structura-plugin-opscr",
    name: "opscr",
    version: "0.17.0",
    author: "Structura",
    description:
      "Import and export opscr manifests, or edit a folder of them beside a diagram that follows",
    apiVersion: "^1.23",
    capabilities: [
      "io:importers",
      "languages:register",
      "ui:panels",
      "diagram:read",
      "diagram:write",
      "events:diagram",
      "storage",
      "files:folder",
      "llm:context",
    ],
  },
  activate(api) {
    // Projections are placed by the host (`api.layout.place`, API 1.21): the plugin sizes and
    // places nothing itself.
    setHostLayout(api.layout);
    // One language (API 1.23, ADR-0015): the host offers it as the importer and the exporter
    // this plugin used to register, and lists it — with the opscr-architect skill as its guide —
    // to agent surfaces.
    api.registerLanguage(opscrLanguage);
    api.registerPanel({
      id: PANE_ID,
      slot: "document-pane",
      title: "opscr",
      component: createOpscrPane(api),
    });
    // On the workspace home: a whole opscr folder set up in one pick.
    api.registerWorkspaceImporter(createWorkspaceImport(api));
    // On a bound diagram whose folder is open, the chat edits its YAML with the opscr skill.
    api.registerChatContext(createChatContext());
  },
});
