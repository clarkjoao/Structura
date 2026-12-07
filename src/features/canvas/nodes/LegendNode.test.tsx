import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/infrastructure/i18n";
import type { Connection } from "@/features/diagram";
import { EdgeMarker } from "@/features/diagram/enums";
import { buildLegend } from "@/features/diagram/utils/legend";
import { LegendContent } from "./LegendNode";

const conn = (id: string, extra: Partial<Connection> = {}): Connection =>
  ({ id, sourceId: "a", targetId: "b", label: "", ...extra }) as Connection;

beforeAll(async () => {
  await i18n.changeLanguage("en");
});

describe("LegendContent", () => {
  it("samples a bidirectional entry with an arrowhead at both ends", () => {
    const legend = buildLegend({}, new Set(), [conn("1", { direction: "bidirectional" })]);
    render(<LegendContent legend={legend} />);
    const sample = screen.getByTestId("legend-edge-sample");
    expect(sample.getAttribute("data-marker-start")).toBe(EdgeMarker.ArrowClosed);
    expect(sample.getAttribute("data-marker-end")).toBe(EdgeMarker.ArrowClosed);
    expect(sample.querySelectorAll("path")).toHaveLength(2);
  });

  it("names entries from kind and technology, or by the author's name", () => {
    const legend = buildLegend({}, new Set(), [
      conn("1", { kind: "event", technology: "Kafka", interaction: "async" }),
    ]);
    const { rerender } = render(<LegendContent legend={legend} />);
    expect(screen.getByTestId("legend-entry").textContent).toBe("Event · Kafka");
    const key = legend.communication[0]!.key;
    rerender(<LegendContent legend={legend} overrides={{ [key]: { label: "Domain events" } }} />);
    expect(screen.getByTestId("legend-entry").textContent).toBe("Domain events");
  });

  it("with an interaction, entries are buttons that report hover and toggle", () => {
    const legend = buildLegend({}, new Set(), [conn("1")]);
    const onHover = vi.fn();
    const onToggle = vi.fn();
    render(
      <LegendContent
        legend={legend}
        layout="rows"
        interaction={{ activeKey: null, pinnedKey: null, onHover, onToggle }}
      />,
    );
    const entry = screen.getByRole("button", { name: /Synchronous/ });
    fireEvent.mouseEnter(entry);
    fireEvent.click(entry);
    fireEvent.mouseLeave(entry);
    const key = legend.communication[0]!.key;
    expect(onHover.mock.calls).toEqual([[key], [null]]);
    expect(onToggle).toHaveBeenCalledWith(key);
  });
});

describe("LegendContent in pt-BR", () => {
  it("names an unnamed asynchronous entry by its interaction, in Portuguese", async () => {
    await i18n.changeLanguage("pt-BR");
    try {
      const legend = buildLegend({}, new Set(), [conn("1", { interaction: "async" })]);
      render(<LegendContent legend={legend} />);
      expect(screen.getByTestId("legend-entry").textContent).toBe("Assíncrona");
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});
