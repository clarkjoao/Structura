import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences";
import { EditorPanelExtensions } from "./EditorPanelExtensions";
import { usePanelExtensions } from "./panelExtensions.context";
import { usePanelLayout } from "./shell/panelFrame.context";

function TabProbe() {
  const [tab, setTab] = usePanelExtensions().useStoredTab("container");
  return (
    <button type="button" onClick={() => setTab("connections")}>
      {tab ?? "none"}
    </button>
  );
}

function LayoutProbe() {
  const { width, collapsed, setCollapsed } = usePanelLayout();
  return (
    <button type="button" onClick={() => setCollapsed(true)}>
      {width}|{String(collapsed)}
    </button>
  );
}

afterEach(() => useCanvasPreferencesStore.setState(useCanvasPreferencesStore.getInitialState()));

describe("the inspector's remembered tab and column", () => {
  it("is remembered only while the panel is mounted when the host keeps none", () => {
    const first = render(<TabProbe />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button").textContent).toBe("connections");
    first.unmount();
    render(<TabProbe />);
    expect(screen.getByRole("button").textContent).toBe("none");
    expect(useCanvasPreferencesStore.getState().elementPanelTabByType).toEqual({});
  });

  it("is a preference of this browser under the editor's provider", () => {
    const first = render(
      <EditorPanelExtensions>
        <TabProbe />
      </EditorPanelExtensions>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(useCanvasPreferencesStore.getState().elementPanelTabByType).toEqual({
      container: "connections",
    });
    first.unmount();
    render(
      <EditorPanelExtensions>
        <TabProbe />
      </EditorPanelExtensions>,
    );
    expect(screen.getByRole("button").textContent).toBe("connections");
  });

  it("gives a bare column a fixed layout that reads and writes no store", () => {
    render(<LayoutProbe />);
    expect(screen.getByRole("button").textContent).toBe("320|false");
    act(() => fireEvent.click(screen.getByRole("button")));
    expect(screen.getByRole("button").textContent).toBe("320|false");
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(false);
  });

  it("follows the editor's preferences under the editor's provider", () => {
    render(
      <EditorPanelExtensions>
        <LayoutProbe />
      </EditorPanelExtensions>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(true);
    expect(screen.getByRole("button").textContent).toBe("320|true");
  });
});
