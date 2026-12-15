import { describe, expect, it } from "vitest";
import type { Component, Connection } from "../model/diagram.types";
import { domainColor } from "../model/boundary";
import { EdgeMarker, StrokeStyle } from "../enums";
import { withPodLinkStyle } from "./k8s-pod";
import {
  applyLegendOverrides,
  buildLegend,
  edgeSignature,
  isLegendEmpty,
  legendEntryName,
} from "./legend";

const panel = (id: string, extra: Record<string, unknown> = {}): Component =>
  ({
    id,
    name: id,
    type: "panel",
    description: "",
    parentId: null,
    ...extra,
  }) as unknown as Component;
const all = (...cs: Component[]) => Object.fromEntries(cs.map((c) => [c.id, c]));
const ids = (...cs: Component[]) => new Set(cs.map((c) => c.id));
const conn = (id: string, extra: Partial<Connection> = {}): Connection =>
  ({ id, sourceId: "a", targetId: "b", label: "", ...extra }) as Connection;

describe("buildLegend", () => {
  it("is empty for a diagram that uses none of it", () => {
    const p = panel("P");
    expect(isLegendEmpty(buildLegend(all(p), ids(p), []))).toBe(true);
  });

  it("lists the boundary types in use, in a fixed order, with their outline", () => {
    const net = panel("N", { boundaryType: "network" });
    const q = panel("Q", { boundaryType: "quantum" });
    const legend = buildLegend(all(net, q), ids(net, q), []);
    expect(legend.boundaryTypes).toEqual([
      { type: "quantum", borderStyle: "solid" },
      { type: "network", borderStyle: "dashed" },
    ]);
  });

  it("lists a bounded context between quantum and system, dotted (ADR-0017)", () => {
    const sys = panel("S", { boundaryType: "system" });
    const bc = panel("BC", { boundaryType: "bounded-context" });
    const q = panel("Q", { boundaryType: "quantum" });
    expect(buildLegend(all(sys, bc, q), ids(sys, bc, q), []).boundaryTypes).toEqual([
      { type: "quantum", borderStyle: "solid" },
      { type: "bounded-context", borderStyle: "dotted" },
      { type: "system", borderStyle: "solid" },
    ]);
  });

  it("lists the domains that colour a boundary, once each, with the colour", () => {
    const vendas = panel("Vendas");
    const a = panel("A", { boundaryType: "quantum", parentId: "Vendas" });
    const b = panel("B", { boundaryType: "system", parentId: "Vendas" });
    const legend = buildLegend(all(vendas, a, b), ids(vendas, a, b), []);
    expect(legend.domains).toEqual([{ name: "Vendas", color: domainColor("Vendas") }]);
  });

  it("does not list a domain for a boundary whose colour was picked", () => {
    const vendas = panel("Vendas");
    const a = panel("A", { boundaryType: "quantum", parentId: "Vendas", panelColor: "#123456" });
    expect(buildLegend(all(vendas, a), ids(vendas, a), []).domains).toEqual([]);
  });

  it("leaves out what is not shown", () => {
    const q = panel("Q", { boundaryType: "quantum" });
    expect(buildLegend(all(q), new Set(), []).boundaryTypes).toEqual([]);
  });

  it("follows the diagram: the last dashed connection going takes its entry with it", () => {
    const withAsync = buildLegend({}, new Set(), [conn("1"), conn("2", { interaction: "async" })]);
    const without = buildLegend({}, new Set(), [conn("1")]);
    expect(withAsync.communication).toHaveLength(2);
    expect(without.communication).toHaveLength(1);
  });
});

describe("communication entries", () => {
  const labels = {
    kind: (kind: string) => kind[0]!.toUpperCase() + kind.slice(1),
    interaction: (i: string) => (i === "sync" ? "Synchronous" : "Asynchronous"),
  };
  const communication = (...cs: Connection[]) => buildLegend({}, new Set(), cs).communication;

  it("groups connections drawn the same way into one entry", () => {
    const entries = communication(
      conn("1"),
      conn("2"),
      conn("3"),
      conn("4", { interaction: "async" }),
      conn("5", { interaction: "async" }),
    );
    expect(entries.map((e) => [e.sample.strokeStyle, e.count])).toEqual([
      [StrokeStyle.Solid, 3],
      [StrokeStyle.Dashed, 2],
    ]);
  });

  it("splits an entry by colour, each sampled with its own", () => {
    const entries = communication(conn("1", { style: { color: "#22c55e" } }), conn("2"));
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.sample.color).sort()).toEqual(["#22c55e", undefined]);
  });

  it("treats a colour the same whatever its case", () => {
    const entries = communication(
      conn("1", { style: { color: "#22C55E" } }),
      conn("2", { style: { color: "#22c55e" } }),
    );
    expect(entries).toHaveLength(1);
  });

  it("splits by width, animation and ends", () => {
    expect(
      communication(
        conn("1"),
        conn("2", { style: { strokeWidth: 3 } }),
        conn("3", { style: { animated: true } }),
        conn("4", { direction: "bidirectional" }),
      ),
    ).toHaveLength(4);
  });

  it("samples a bidirectional connection with both ends", () => {
    const [entry] = communication(conn("1", { direction: "bidirectional" }));
    expect(entry!.sample.markerStart).toBe(EdgeMarker.ArrowClosed);
    expect(entry!.sample.markerEnd).toBe(EdgeMarker.ArrowClosed);
  });

  it("samples a backward connection with its arrowhead at the source", () => {
    const [entry] = communication(conn("1", { direction: "backward" }));
    expect(entry!.sample.markerStart).toBe(EdgeMarker.ArrowClosed);
    expect(entry!.sample.markerEnd).toBe(EdgeMarker.None);
  });

  it("gives a backward connection its own entry, apart from a forward one", () => {
    expect(communication(conn("1"), conn("2", { direction: "backward" }))).toHaveLength(2);
    expect(communication(conn("1"), conn("2", { direction: "unidirectional" }))).toHaveLength(1);
  });

  it("orders by use, then by signature", () => {
    const entries = communication(
      conn("1", { interaction: "async" }),
      conn("2"),
      conn("3"),
      conn("4", { interaction: "async" }),
      conn("5", { interaction: "async" }),
    );
    expect(entries.map((e) => e.count)).toEqual([3, 2]);
    const tie = communication(conn("a", { interaction: "async" }), conn("b"));
    const again = communication(conn("b"), conn("a", { interaction: "async" }));
    expect(tie.map((e) => e.key)).toEqual(again.map((e) => e.key));
  });

  it("collects kinds and technologies, technology trimmed and case-insensitive", () => {
    const [entry] = communication(
      conn("1", { kind: "call", technology: "HTTP" }),
      conn("2", { kind: "call", technology: " http " }),
      conn("3", { kind: "call", technology: "gRPC" }),
    );
    expect(entry!.kinds).toEqual(["call"]);
    expect(entry!.technologies).toEqual(["HTTP", "gRPC"]);
  });

  it("draws an in-pod link dashed in the pod colour, as the canvas does", () => {
    const ns = {
      id: "ns",
      name: "ns",
      type: "k8s-namespace",
      parentId: null,
    } as unknown as Component;
    const pod = {
      id: "pod",
      name: "pod",
      type: "k8s-pod",
      parentId: "ns",
    } as unknown as Component;
    const a = {
      id: "a",
      name: "a",
      type: "k8s-container",
      parentId: "pod",
    } as unknown as Component;
    const b = {
      id: "b",
      name: "b",
      type: "k8s-container",
      parentId: "pod",
    } as unknown as Component;
    const c = conn("1");
    const components = all(ns, pod, a, b);
    const drawn = withPodLinkStyle(c, components);
    const [entry] = buildLegend(components, new Set(), [c]).communication;
    expect(edgeSignature(c, components)).toBe(edgeSignature(drawn, {}));
    expect(entry!.sample.color).toBe(drawn.style?.color);
  });

  describe("names", () => {
    it("is kind · technology", () => {
      const [entry] = communication(conn("1", { kind: "event", technology: "Kafka" }));
      expect(legendEntryName(entry!, undefined, labels)).toBe("Event · Kafka");
    });

    it("caps technologies at two and counts the rest", () => {
      const [entry] = communication(
        conn("1", { technology: "HTTP" }),
        conn("2", { technology: "gRPC" }),
        conn("3", { technology: "GraphQL" }),
      );
      expect(legendEntryName(entry!, undefined, labels)).toBe("HTTP, gRPC +1");
    });

    it("falls back to the interaction with neither kind nor technology", () => {
      const entry = {
        ...communication(conn("1", { interaction: "async" }))[0]!,
        kinds: [],
      };
      expect(legendEntryName(entry, undefined, labels)).toBe("Asynchronous");
    });

    it("never uses the connection's label", () => {
      const [entry] = communication(conn("1", { label: "envia pedido", technology: "SQS" }));
      expect(legendEntryName(entry!, undefined, labels)).not.toContain("envia");
    });

    it("prefers the author's name, and a blank one restores the generated name", () => {
      const [entry] = communication(conn("1", { kind: "event", technology: "Kafka" }));
      expect(legendEntryName(entry!, { label: "Domain events" }, labels)).toBe("Domain events");
      expect(legendEntryName(entry!, { label: "  " }, labels)).toBe("Event · Kafka");
    });
  });

  describe("overrides", () => {
    it("leaves hidden entries out of what readers see, and lists them apart", () => {
      const legend = buildLegend({}, new Set(), [conn("1"), conn("2", { interaction: "async" })]);
      const dashed = legend.communication.find((e) => e.sample.strokeStyle === StrokeStyle.Dashed)!;
      const { visible, hidden } = applyLegendOverrides(legend, { [dashed.key]: { hidden: true } });
      expect(visible.communication).toHaveLength(1);
      expect(hidden.map((e) => e.key)).toEqual([dashed.key]);
    });

    it("an override for a signature no longer drawn does nothing", () => {
      const legend = buildLegend({}, new Set(), [conn("1")]);
      expect(applyLegendOverrides(legend, { gone: { hidden: true } }).visible).toBe(legend);
    });
  });
});
