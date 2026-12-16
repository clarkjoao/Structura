import { act, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { useEdgeEditing } from "../edges/edgeEditing.context";
import { usePanelExtensions } from "../panels/ElementPanel/panelExtensions.context";
import { useCodeEditor } from "@/lib/code-editor/codeEditor";
import { CanvasThemeProvider } from "@/lib/theme/CanvasThemeProvider";
import { useCanvasTheme } from "@/lib/theme/canvasTheme";
import { CanvasNavigationProvider, useCanvasNavigate } from "./CanvasNavigationContext";
import { RouterCanvasNavigation } from "./RouterCanvasNavigation";

/**
 * What the canvas asks its host for, and what it gets from a host that provides nothing (the
 * read-only viewer, ADR-0020): every default is inert, and none of it throws.
 */

/** Calls every function on `target` with no arguments: the defaults ignore them. */
const callAll = (target: object): void => {
  for (const value of Object.values(target)) {
    if (typeof value === "function") Reflect.apply(value, undefined, []);
  }
};

describe("navigation", () => {
  it("does nothing by default", () => {
    const { result } = renderHook(() => useCanvasNavigate());
    expect(() => result.current({ kind: "service", id: "s1" })).not.toThrow();
  });

  it("hands a host's function the target", () => {
    const navigate = vi.fn();
    const { result } = renderHook(() => useCanvasNavigate(), {
      wrapper: ({ children }) => (
        <CanvasNavigationProvider value={navigate}>{children}</CanvasNavigationProvider>
      ),
    });
    result.current({ kind: "diagram", id: "d1" });
    expect(navigate).toHaveBeenCalledWith({ kind: "diagram", id: "d1" });
  });

  it("goes through the app's router when the app provides it", () => {
    function Probe() {
      const navigate = useCanvasNavigate();
      const location = useLocation();
      return (
        <>
          <button onClick={() => navigate({ kind: "service", id: "a b" })}>service</button>
          <button onClick={() => navigate({ kind: "diagram", id: "d9" })}>diagram</button>
          <output data-testid="at">{location.pathname + location.search}</output>
        </>
      );
    }
    render(
      <MemoryRouter>
        <RouterCanvasNavigation>
          <Probe />
        </RouterCanvasNavigation>
      </MemoryRouter>,
    );
    act(() => screen.getByText("service").click());
    expect(screen.getByTestId("at").textContent).toBe("/services?serviceId=a%20b");
    act(() => screen.getByText("diagram").click());
    expect(screen.getByTestId("at").textContent).toBe("/model/d9");
  });
});

describe("edge editing", () => {
  it("is a diagram with no connection and actions that do nothing, by default", () => {
    function useDefaults() {
      const editing = useEdgeEditing();
      return {
        id: editing.useActiveDiagramId(),
        connection: editing.useConnection("c1"),
        actions: editing.actions(),
        toolbar: editing.Toolbar,
      };
    }
    const { result } = renderHook(useDefaults);
    expect(result.current.id).toBeNull();
    expect(result.current.connection).toBeUndefined();
    expect(result.current.toolbar).toBeNull();
    expect(result.current.actions.activeDiagramId).toBeNull();
    expect(() => callAll(result.current.actions)).not.toThrow();
  });
});

describe("panel extensions", () => {
  it("add nothing by default, and remember a tab only while the panel is mounted", () => {
    function useDefaults() {
      const extensions = usePanelExtensions();
      const [tab, setTab] = extensions.useStoredTab("component");
      return {
        extensions,
        tab,
        setTab,
        showChanges: extensions.useShowVersionChanges(),
        lock: extensions.useTextLock("e1"),
      };
    }
    const { result } = renderHook(useDefaults);
    const { extensions, lock } = result.current;
    expect(extensions.CollabWarning).toBeNull();
    expect(extensions.PluginSections).toBeNull();
    expect(extensions.MultiSelect).toBeNull();
    expect(result.current.showChanges).toBe(true);
    expect(lock.lockedBy).toBeNull();
    expect(() => {
      lock.onFocus();
      lock.onBlur();
      extensions.selectEdge("e1");
      Reflect.apply(extensions.focusDuplicatedNodes, undefined, []);
      Reflect.apply(extensions.runKindOutcome, undefined, []);
    }).not.toThrow();
    expect(Reflect.apply(extensions.commitKindName, undefined, [])).toBe(false);

    expect(result.current.tab).toBeUndefined();
    act(() => result.current.setTab("connections"));
    expect(result.current.tab).toBe("connections");
  });
});

describe("the code editor", () => {
  it("is plain text by default: the value, else the default value", () => {
    function Probe({ value }: { value?: string }) {
      const Editor = useCodeEditor();
      return value === undefined ? (
        <Editor defaultValue="from default" />
      ) : (
        <Editor value={value} />
      );
    }
    const { unmount } = render(<Probe value='{"a":1}' />);
    expect(screen.getByText('{"a":1}')).toBeTruthy();
    unmount();
    render(<Probe />);
    expect(screen.getByText("from default")).toBeTruthy();
  });
});

describe("the theme", () => {
  it("is light unless a host says otherwise", () => {
    expect(renderHook(() => useCanvasTheme()).result.current).toBe("light");
    const { result } = renderHook(() => useCanvasTheme(), {
      wrapper: ({ children }) => <CanvasThemeProvider theme="dark">{children}</CanvasThemeProvider>,
    });
    expect(result.current).toBe("dark");
  });
});
