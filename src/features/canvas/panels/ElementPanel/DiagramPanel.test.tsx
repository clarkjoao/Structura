import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderInEditor as render } from "./test-utils/renderInEditor";
import i18n from "@/infrastructure/i18n";
import { useDiagramStore } from "@/features/diagram";
import { useCanvasPreferencesStore } from "@/features/canvas/preferences";
import DiagramPanel from "./DiagramPanel";

function seed() {
  const store = useDiagramStore.getState();
  const diagram = store.addDiagram("Checkout", "container");
  store.openDiagram(diagram.id);
  store.updateDiagramDescription(diagram.id, "How orders are paid");
  return diagram.id;
}

const diagramOf = (id: string) => useDiagramStore.getState().diagrams[id];

describe("DiagramPanel (nothing selected)", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    useCanvasPreferencesStore.setState({ elementPanelCollapsed: false });
  });

  it("shows the diagram's name, level and description", () => {
    seed();
    render(<DiagramPanel />);
    expect(screen.getByDisplayValue("Checkout")).toBeTruthy();
    expect(screen.getByLabelText("Level")).toHaveProperty("value", "container");
    expect(screen.getByDisplayValue("How orders are paid")).toBeTruthy();
  });

  it("renames on blur, not per keystroke", () => {
    const id = seed();
    render(<DiagramPanel />);
    const name = screen.getByDisplayValue("Checkout");
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "Checkout v2" } });
    expect(diagramOf(id).name).toBe("Checkout");
    fireEvent.blur(name);
    expect(diagramOf(id).name).toBe("Checkout v2");
  });

  it("changes the level", () => {
    const id = seed();
    render(<DiagramPanel />);
    fireEvent.change(screen.getByLabelText("Level"), { target: { value: "component" } });
    expect(diagramOf(id).level).toBe("component");
  });

  it("offers the legend's three states, automatic written as nothing", () => {
    const id = seed();
    render(<DiagramPanel />);
    const radio = (name: string) => screen.getByRole("radio", { name });
    expect(radio("Auto").getAttribute("aria-checked")).toBe("true");
    expect(diagramOf(id).showLegend).toBeUndefined();
    fireEvent.click(radio("Always"));
    expect(diagramOf(id).showLegend).toBe(true);
    fireEvent.click(radio("Never"));
    expect(diagramOf(id).showLegend).toBe(false);
    fireEvent.click(radio("Auto"));
    expect("showLegend" in diagramOf(id)).toBe(false);
  });

  it("previews what the legend will say, from what the diagram uses", () => {
    const store = useDiagramStore.getState();
    const id = seed();
    const a = store.addComponent("system", "A", null, { x: 0, y: 0 });
    const b = store.addComponent("system", "B", null, { x: 300, y: 0 });
    const conn = store.addConnection(a.id, b.id, "events")!;
    store.updateConnection(conn.id, { interaction: "async" });
    render(<DiagramPanel />);
    expect(diagramOf(id).showLegend).toBeUndefined();
    expect(screen.getByText("Asynchronous")).toBeTruthy();
  });

  it("renames an entry, and a cleared name restores the generated one", () => {
    const store = useDiagramStore.getState();
    const id = seed();
    const a = store.addComponent("system", "A", null, { x: 0, y: 0 });
    const b = store.addComponent("system", "B", null, { x: 300, y: 0 });
    const conn = store.addConnection(a.id, b.id, "events")!;
    store.updateConnection(conn.id, { kind: "event", technology: "Kafka" });
    render(<DiagramPanel />);
    const field = screen.getByLabelText("Name for “Event · Kafka”");
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "Domain events" } });
    fireEvent.blur(field);
    const [key] = Object.keys(diagramOf(id).legendOverrides ?? {});
    expect(diagramOf(id).legendOverrides?.[key!]).toEqual({ label: "Domain events" });
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    expect(diagramOf(id).legendOverrides).toBeUndefined();
  });

  it("hides an entry and still lists it, marked hidden", () => {
    const store = useDiagramStore.getState();
    const id = seed();
    const a = store.addComponent("system", "A", null, { x: 0, y: 0 });
    const b = store.addComponent("system", "B", null, { x: 300, y: 0 });
    store.addConnection(a.id, b.id, "calls");
    render(<DiagramPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Hide “Synchronous” from the legend" }));
    const [key] = Object.keys(diagramOf(id).legendOverrides ?? {});
    expect(diagramOf(id).legendOverrides?.[key!]).toEqual({ hidden: true });
    const entries = screen.getAllByTestId("legend-panel-entry");
    expect(entries).toHaveLength(1);
    expect(entries[0]!.getAttribute("data-hidden")).toBe("true");
  });

  describe("colour by technology", () => {
    function withTechnologies(technologies: string[]) {
      const store = useDiagramStore.getState();
      const id = seed();
      technologies.forEach((technology, i) => {
        const a = store.addComponent("system", `A${i}`, null, { x: 0, y: i * 200 });
        const b = store.addComponent("system", `B${i}`, null, { x: 300, y: i * 200 });
        const c = store.addConnection(a.id, b.id, "calls")!;
        store.updateConnection(c.id, { technology });
      });
      return id;
    }

    it("with no technology, says so and offers nothing to colour", () => {
      seed();
      render(<DiagramPanel />);
      expect(screen.getByText(/No connection has a technology yet/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Colour the rest" })).toBeNull();
    });

    it("is disabled, and says why, once every technology has a colour", () => {
      withTechnologies(["Kafka"]);
      render(<DiagramPanel />);
      fireEvent.click(screen.getByRole("button", { name: "Colour of Kafka" }));
      fireEvent.click(screen.getByRole("button", { name: "#ea580c" }));
      expect(screen.getByRole("button", { name: "Colour the rest" })).toHaveProperty(
        "disabled",
        true,
      );
      expect(screen.getByText(/already has a colour/)).toBeTruthy();
    });

    it("lets the author pick each technology's colour, a free one, or none", () => {
      const id = withTechnologies(["Kafka", "kafka", "HTTP"]);
      render(<DiagramPanel />);
      const colours = () =>
        Object.values(diagramOf(id).snapshot.connections).map((c) => [
          c.technology,
          c.style?.color,
        ]);
      const rows = () => screen.getAllByTestId("technology-color-row").map((r) => r.textContent);
      expect(rows()).toEqual(["Kafkano colour · 2", "HTTPno colour · 1"]);

      fireEvent.click(screen.getByRole("button", { name: "Colour of Kafka" }));
      fireEvent.click(screen.getByRole("button", { name: "#c026d3" }));
      expect(colours()).toEqual([
        ["Kafka", "#c026d3"],
        ["kafka", "#c026d3"],
        ["HTTP", undefined],
      ]);

      fireEvent.click(screen.getByRole("button", { name: "Colour of HTTP" }));
      const free = screen.getByLabelText("Any colour for HTTP") as HTMLInputElement;
      fireEvent.input(free, { target: { value: "#123456" } });
      expect(colours()[2]).toEqual(["HTTP", undefined]);
      free.dispatchEvent(new Event("change"));
      expect(colours()[2]).toEqual(["HTTP", "#123456"]);

      fireEvent.click(screen.getByRole("button", { name: "Colour of Kafka" }));
      fireEvent.click(screen.getByRole("button", { name: "No colour" }));
      expect(colours().slice(0, 2)).toEqual([
        ["Kafka", undefined],
        ["kafka", undefined],
      ]);
    });

    it("asks with the count, then colours", () => {
      const id = withTechnologies(["Kafka", "HTTP", "kafka"]);
      render(<DiagramPanel />);
      fireEvent.click(screen.getByRole("button", { name: "Colour the rest" }));
      expect(screen.getByText("Colour 3 connections? Technologies: 2.")).toBeTruthy();
      expect(screen.queryByRole("note")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Colour" }));
      const colours = Object.values(diagramOf(id).snapshot.connections).map((c) => c.style?.color);
      expect(colours.every(Boolean)).toBe(true);
      expect(new Set(colours).size).toBe(2);
    });

    it("warns that colours repeat past the palette", () => {
      withTechnologies(Array.from({ length: 9 }, (_, i) => `T${i}`));
      render(<DiagramPanel />);
      fireEvent.click(screen.getByRole("button", { name: "Colour the rest" }));
      expect(screen.getByRole("note").textContent).toMatch(/repeat/);
    });
  });

  it("closing folds the panel to its rail", () => {
    seed();
    render(<DiagramPanel />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
    });
    expect(useCanvasPreferencesStore.getState().elementPanelCollapsed).toBe(true);
  });
});
