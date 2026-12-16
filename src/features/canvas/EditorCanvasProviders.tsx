import type { ReactNode } from "react";
import { useTheme } from "@/hooks/useTheme";
import { CodeEditorProvider } from "@/lib/code-editor/codeEditor";
import { LazyMonacoEditor } from "@/lib/monaco/LazyMonacoEditor";
import { CanvasThemeProvider } from "@/lib/theme/CanvasThemeProvider";
import { useComponentIcon } from "@/features/diagram/store/selectors/icon.selectors";
import { WorkspaceComponentIconContext } from "./components/icons/componentIconLookupContext";
import { EditorPresence } from "./contexts/EditorPresence";
import { EditorEdgeEditing } from "./edges/editorEdgeEditing";
import { EditorPanelExtensions } from "./panels/ElementPanel/EditorPanelExtensions";

/**
 * Everything the canvas takes from the editor's store, collaboration and plugins, provided once
 * above the editor's routes. The read-only viewer mounts none of it (ADR-0020), and the same
 * components then show nobody, edit nothing and ask no store.
 */
export function EditorCanvasProviders({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return (
    <CanvasThemeProvider theme={theme}>
      <CodeEditorProvider value={LazyMonacoEditor}>
        <EditorPresence>
          <EditorPanelExtensions>
            <WorkspaceComponentIconContext.Provider value={useComponentIcon}>
              <EditorEdgeEditing>{children}</EditorEdgeEditing>
            </WorkspaceComponentIconContext.Provider>
          </EditorPanelExtensions>
        </EditorPresence>
      </CodeEditorProvider>
    </CanvasThemeProvider>
  );
}
