import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

// Resolve the build-only virtual module to an empty list so anything importing the plugin
// registry loads under test. Individual tests override via vi.mock("./bundled-plugins").
function bundledPluginsStub(): Plugin {
  const id = "virtual:structura-bundled-plugins";
  const resolved = "\0" + id;
  return {
    name: "structura-bundled-plugins-stub",
    resolveId: (x) => (x === id ? resolved : undefined),
    load: (x) => (x === resolved ? "export const bundledPlugins = [];" : undefined),
  };
}

export default defineConfig({
  plugins: [react(), bundledPluginsStub()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.tsx"],
    // scripts/: pure helpers of the dev tooling (e.g. the perf:large harness), not the app.
    include: ["src/**/*.{test,spec}.{ts,tsx}", "scripts/**/*.test.ts"],
    testTimeout: 90000,
    // `npm run test:coverage`: the code written for `@structura/view` (ADR-0020), held to 90%. Not a
    // gate on the whole app: a file joins this list when it is new, and stays.
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "src/components/ui/portalContainer.ts",
        "src/features/canvas/EditorCanvasProviders.tsx",
        "src/features/canvas/contexts/CanvasNavigationContext.tsx",
        "src/features/canvas/contexts/EditorPresence.tsx",
        "src/features/canvas/contexts/PresenceHighlightContext.ts",
        "src/features/canvas/contexts/RouterCanvasNavigation.tsx",
        "src/features/canvas/edges/edgeEditing.context.ts",
        "src/features/canvas/edges/editorEdgeEditing.tsx",
        "src/features/canvas/flow/reader.ts",
        "src/features/canvas/flow/reading/EditorFlowReadingRail.tsx",
        "src/features/canvas/focus/focusDuplicatedNodes.ts",
        "src/features/canvas/focus/useFrameDiagram.ts",
        "src/features/canvas/panels/ElementPanel/EditorPanelExtensions.tsx",
        "src/features/canvas/panels/ElementPanel/EditorPanelStore.tsx",
        "src/features/canvas/panels/ElementPanel/panelExtensions.context.ts",
        "src/features/canvas/panels/ElementPanel/shell/EditorPanelLayout.tsx",
        "src/features/canvas/panels/ElementPanel/shell/InspectorRailToggle.tsx",
        "src/features/canvas/preferences/element-panel-width.ts",
        "src/features/canvas/selection-actions/requestReferencesTab.ts",
        "src/features/canvas/state/scopedStore.tsx",
        "src/features/diagram-kinds/kindContext.ts",
        "src/features/diagram-kinds/useKindText.ts",
        "src/features/elements/localeBundles.ts",
        "src/features/viewer/host/kvLegendMemory.ts",
        "src/features/viewer/i18n/viewerI18n.tsx",
        "src/features/viewer/i18n/viewerLocale.ts",
        "src/features/viewer/legendMemory.ts",
        "src/lib/clipboard/svgMarkup.ts",
        "src/lib/code-editor/codeEditor.ts",
        "src/lib/code-editor/PlainCodeEditor.tsx",
        "src/lib/i18n/appI18n.ts",
        "src/lib/theme/canvasTheme.ts",
        "src/lib/theme/CanvasThemeProvider.tsx",
        "src/view/mount.tsx",
        "src/view/ViewerErrorBoundary.tsx",
        "src/view/ShadowHost.tsx",
        "src/view/diagramCheck.ts",
        "src/view/StructuraView.tsx",
        "src/view/index.ts",
        "tools/shadow-scope-postcss.mjs",
      ],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
    // No retries: a retry hides test-isolation bugs (a flaky test passes on the second try).
    retry: 0,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "@collab-protocol": path.resolve(import.meta.dirname, "./server/src/collab/protocol.ts"),
    },
  },
});
