import { describe, expect, it } from "vitest";
import type { Component, Connection, Diagram } from "@/features/diagram";
import { StrokeStyle } from "@/features/diagram/enums";
import { withPodLinkStyle } from "@/features/diagram/utils/k8s-pod";
import { edgeSignature } from "@/features/diagram/utils/legend";
import { buildEdge, type EdgeBuildParams } from "./buildEdges";

/**
 * The legend promises that two entries look different on the canvas, and that one entry's edges
 * look the same. That holds only while `edgeSignature` reads what `buildEdge` draws: this test
 * builds both from the same connections and checks they agree.
 */
const conn = (id: string, extra: Partial<Connection> = {}): Connection =>
  ({ id, sourceId: "a", targetId: "b", label: "", ...extra }) as Connection;

const params: EdgeBuildParams = {
  diagram: { snapshot: { components: {}, connections: {} } } as unknown as Diagram,
  selectedEdgeIds: new Set<string>(),
  isPlaying: false,
  isRecording: false,
  activeStep: null,
  flowHighlight: { activeConnId: null, participantConnIds: new Set(), openFrameConnIds: new Set() },
  flowBadges: null,
  coverage: null,
};

const components = Object.fromEntries(
  (
    [
      { id: "pod", type: "k8s-pod", parentId: null },
      { id: "c1", type: "k8s-container", parentId: "pod" },
      { id: "c2", type: "k8s-container", parentId: "pod" },
    ] as const
  ).map((c) => [c.id, { ...c, name: c.id, description: "" } as unknown as Component]),
);

/** What a reader can see of a drawn edge. */
function drawn(connection: Connection): string {
  const edge = buildEdge(withPodLinkStyle(connection, components), undefined, params);
  const data = edge.data as { color?: string; strokeStyle?: string; strokeWidth?: number };
  const marker = (m: unknown) => (m && typeof m === "object" && "type" in m ? m.type : "none");
  return JSON.stringify([
    data.color?.trim().toLowerCase() ?? "default",
    data.strokeStyle ?? StrokeStyle.Solid,
    data.strokeWidth,
    Boolean(edge.animated),
    marker(edge.markerStart),
    marker(edge.markerEnd),
  ]);
}

const FIXTURES: Connection[] = [
  conn("plain"),
  conn("plain-twin", { kind: "event", technology: "Kafka" }),
  conn("async", { interaction: "async" }),
  conn("legacy-event", { intent: "event" }),
  conn("legacy-dependency", { intent: "dependency" }),
  conn("green", { style: { color: "#22c55e" } }),
  conn("green-upper", { style: { color: "#22C55E" } }),
  conn("wide", { style: { strokeWidth: 3 } }),
  conn("dotted", { style: { strokeStyle: StrokeStyle.Dotted } }),
  conn("animated", { style: { animated: true } }),
  conn("both-ends", { direction: "bidirectional" }),
  conn("pod-link", { sourceId: "c1", targetId: "c2" }),
];

describe("legend signature ⇔ drawn edge", () => {
  it("two connections share a signature exactly when they are drawn the same", () => {
    for (const a of FIXTURES) {
      for (const b of FIXTURES) {
        const sameSignature = edgeSignature(a, components) === edgeSignature(b, components);
        const sameDrawing = drawn(a) === drawn(b);
        expect([a.id, b.id, sameSignature]).toEqual([a.id, b.id, sameDrawing]);
      }
    }
  });

  it("transient state does not change the signature", () => {
    const c = conn("plain");
    const before = edgeSignature(c, components);
    buildEdge(c, undefined, {
      ...params,
      selectedEdgeIds: new Set(["plain"]),
      isCompareMode: true,
    });
    expect(edgeSignature(c, components)).toBe(before);
  });
});
