import { act, renderHook } from "@testing-library/react";
import { useContext } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { useDiagramStore } from "@/features/diagram/store";
import { useTheme } from "@/hooks/useTheme";
import { useCodeEditor } from "@/lib/code-editor/codeEditor";
import { LazyMonacoEditor } from "@/lib/monaco/LazyMonacoEditor";
import { useCanvasTheme } from "@/lib/theme/canvasTheme";
import { SEED_DIAGRAMS } from "@/fixtures/seeds";
import { EditorCanvasProviders } from "./EditorCanvasProviders";
import { useEdgeEditing } from "./edges/edgeEditing.context";
import { useCanvasSelectionStore } from "./hooks/useCanvasSelectionStore";
import { PanelStoreContext } from "./panels/ElementPanel/panelSource";
import { usePanelExtensions } from "./panels/ElementPanel/panelExtensions.context";
import { useCanvasPreferencesStore } from "./preferences";
import { usePeerOnNode } from "./contexts/PresenceHighlightContext";

/**
 * The editor provides, once above its routes, everything the shared canvas asks its host for
 * (ADR-0020): these are the values it provides, called the way the canvas calls them.
 */

afterEach(() => {
  useCanvasSelectionStore.getState().clearSelection();
  useCanvasPreferencesStore.setState({ elementPanelTabByType: {} });
  useDiagramStore.setState({ activeDiagramId: null });
});

describe("EditorCanvasProviders", () => {
  it("provides the app's theme, Monaco and the editor's panel extensions", () => {
    const { result } = renderHook(
      () => ({
        theme: useCanvasTheme(),
        Editor: useCodeEditor(),
        extensions: usePanelExtensions(),
        edge: useEdgeEditing(),
        peer: usePeerOnNode("n1"),
      }),
      { wrapper: EditorCanvasProviders },
    );
    expect(result.current.theme).toBe("light");
    expect(result.current.Editor).toBe(LazyMonacoEditor);
    expect(result.current.extensions.CollabWarning).not.toBeNull();
    expect(result.current.extensions.MultiSelect).not.toBeNull();
    expect(result.current.edge.Toolbar).not.toBeNull();
    expect(result.current.peer).toBeNull();
  });

  it("follows the app's theme", () => {
    const { result } = renderHook(() => ({ canvas: useCanvasTheme(), app: useTheme() }), {
      wrapper: EditorCanvasProviders,
    });
    act(() => result.current.app.setTheme("dark"));
    expect(result.current.canvas).toBe("dark");
    act(() => result.current.app.setTheme("light"));
    expect(result.current.canvas).toBe("light");
  });

  it("selects the connection a related-connection button names", () => {
    const { result } = renderHook(() => usePanelExtensions(), { wrapper: EditorCanvasProviders });
    act(() => result.current.selectEdge("edge-7"));
    expect(useCanvasSelectionStore.getState().selectedEdgeId).toBe("edge-7");
  });

  it("remembers the tab last used per element type in the preferences", () => {
    function useTab() {
      const [tab, setTab] = usePanelExtensions().useStoredTab("component");
      return { tab, setTab };
    }
    const { result } = renderHook(useTab, { wrapper: EditorCanvasProviders });
    expect(result.current.tab).toBeUndefined();
    act(() => result.current.setTab("connections"));
    expect(result.current.tab).toBe("connections");
    expect(useCanvasPreferencesStore.getState().elementPanelTabByType["component"]).toBe(
      "connections",
    );
  });

  it("reads the version-changes preference and the text lock from the editor's stores", () => {
    function useReads() {
      const extensions = usePanelExtensions();
      return { shown: extensions.useShowVersionChanges(), lock: extensions.useTextLock("e1") };
    }
    const { result } = renderHook(useReads, { wrapper: EditorCanvasProviders });
    expect(typeof result.current.shown).toBe("boolean");
    expect(result.current.lock.lockedBy).toBeNull();
  });

  it("hands the panels the workspace store through the bindings", () => {
    const diagram = Object.values(SEED_DIAGRAMS)[0]!;
    function useBindings() {
      const bindings = useContext(PanelStoreContext);
      return {
        diagram: bindings.useActiveDiagram(),
        id: bindings.useActiveDiagramId(),
        diagrams: bindings.useDiagrams(),
        components: bindings.useResolvedComponents(),
        component: bindings.useComponent("none"),
        connections: bindings.useConnections(),
        flows: bindings.useActiveFlows(),
        layouts: bindings.useResolvedNodeLayouts(),
        services: bindings.useAllServices(),
        actions: bindings.useActions(),
      };
    }
    const { result, rerender } = renderHook(useBindings, { wrapper: EditorCanvasProviders });
    expect(result.current.id).toBeNull();
    expect(result.current.flows).toBeUndefined();
    expect(typeof result.current.actions.updateComponent).toBe("function");

    act(() =>
      useDiagramStore.setState({
        diagrams: { [diagram.id]: diagram },
        activeDiagramId: diagram.id,
      }),
    );
    rerender();
    expect(result.current.id).toBe(diagram.id);
    expect(result.current.flows).toBeDefined();
    expect(result.current.diagram?.id).toBe(diagram.id);
    expect(Object.keys(result.current.components).length).toBeGreaterThan(0);
  });
});
