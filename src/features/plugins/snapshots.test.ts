import { describe, expect, it } from "vitest";
import type { Component, Connection, Diagram, Flow, ServiceDefinition } from "@/features/diagram";
import {
  sanitizeComponentPatch,
  sanitizeServicePatch,
  toComponentSnapshot,
  toConnectionSnapshot,
  toDiagramSnapshot,
  toFlowSnapshot,
  toServiceSnapshot,
} from "./snapshots";
import type { PluginComponentPatch, PluginServicePatch } from "./plugin.types";

const component: Component = {
  id: "c1",
  type: "system",
  name: "Billing",
  description: "Billing system",
  parentId: null,
  tags: ["core"],
};

const connection: Connection = {
  id: "e1",
  sourceId: "c1",
  targetId: "c2",
  label: "calls",
  technology: "gRPC",
};

const service: ServiceDefinition = {
  id: "s1",
  name: "billing-svc",
  description: "Billing service",
  repositoryUrl: "https://example.com/billing",
  technology: ["node"],
  owner: "team-billing",
};

describe("toComponentSnapshot", () => {
  it("projects component fields and layout position/size", () => {
    const snapshot = toComponentSnapshot(component, {
      elementId: "c1",
      x: 10,
      y: 20,
      width: 200,
      height: 100,
    });
    expect(snapshot).toEqual({
      id: "c1",
      type: "system",
      label: "Billing",
      description: "Billing system",
      parentId: null,
      position: { x: 10, y: 20 },
      size: { width: 200, height: 100 },
      tags: ["core"],
      serviceId: null,
      cloudServiceId: null,
      technology: null,
      linkedDiagramId: null,
      boundaryType: null,
      domain: null,
    });
  });

  it("exposes the diagram a component opens (API 1.13)", () => {
    expect(toComponentSnapshot({ ...component, linkedDiagramId: "d9" }).linkedDiagramId).toBe("d9");
  });

  it("exposes the catalog service and technology of a cloud component (API 1.10)", () => {
    const lambda = {
      ...component,
      type: "aws-compute",
      ...{ ["cloudServiceId"]: "lambda" },
      technology: "Python",
    } as unknown as Component;
    expect(toComponentSnapshot(lambda)).toMatchObject({
      cloudServiceId: "lambda",
      technology: "Python",
    });
  });

  it("returns null position/size when nothing is known", () => {
    const snapshot = toComponentSnapshot(component);
    expect(snapshot.position).toBeNull();
    expect(snapshot.size).toBeNull();
  });
});

describe("toConnectionSnapshot / toServiceSnapshot", () => {
  it("projects connections with null defaults", () => {
    expect(toConnectionSnapshot(connection)).toEqual({
      id: "e1",
      sourceId: "c1",
      targetId: "c2",
      label: "calls",
      description: null,
      technology: "gRPC",
      // v1.25 — a plain edge is synchronous with no kind.
      interaction: "sync",
      kind: null,
    });
  });

  it("projects services", () => {
    expect(toServiceSnapshot(service).owner).toBe("team-billing");
    expect(toServiceSnapshot(service).technology).toEqual(["node"]);
  });
});

describe("toDiagramSnapshot", () => {
  it("projects all components and connections", () => {
    const diagram: Diagram = {
      id: "d1",
      name: "Context",
      level: "context",
      createdAt: 0,
      updatedAt: 0,
      snapshot: {
        components: { c1: component },
        connections: { e1: connection },
        flows: {},
        iconLibrary: {},
      },
      nodeLayouts: { c1: { elementId: "c1", x: 1, y: 2 } },
      edgeLayouts: {},
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    const snapshot = toDiagramSnapshot(diagram);
    expect(snapshot.components).toHaveLength(1);
    expect(snapshot.components[0].position).toEqual({ x: 1, y: 2 });
    expect(snapshot.connections).toHaveLength(1);
    expect(snapshot.description).toBeNull();
  });
});

describe("patch sanitizers", () => {
  it("keeps only whitelisted component fields", () => {
    // Simulates untyped plugin JS: extra fields and wrong element types must be dropped.
    const raw: Record<string, unknown> = {
      name: "New name",
      description: "New description",
      tags: ["a", 42],
      parentId: "sneaky",
      locked: true,
    };
    const patch = raw as PluginComponentPatch;
    expect(sanitizeComponentPatch(patch)).toEqual({
      name: "New name",
      description: "New description",
      tags: ["a"],
    });
  });

  it("keeps only whitelisted service fields", () => {
    const raw: Record<string, unknown> = {
      name: "svc",
      repositoryUrl: "https://example.com",
      sources: [{ evil: true }],
      metadata: { github: {} },
    };
    const patch = raw as PluginServicePatch;
    expect(sanitizeServicePatch(patch)).toEqual({
      name: "svc",
      repositoryUrl: "https://example.com",
    });
  });
});

describe("toFlowSnapshot (API 1.25)", () => {
  it("lists steps in reading order with branches and null text", () => {
    const flow: Flow = {
      id: "f1",
      name: "Checkout",
      mermaid: "",
      diagramId: "d1",
      entryStepId: "s1",
      steps: {
        s3: { id: "s3", type: "action", componentId: "c2", note: "after" },
        s2: { id: "s2", type: "action", connectionId: "e1", isAsync: true },
        s1: {
          id: "s1",
          type: "condition",
          conditionKind: "alt",
          branches: [{ label: "paid", nextId: "s2" }],
          next: "s3",
        },
        orphan: { id: "orphan", type: "note", note: "unreached" },
      },
    };
    const snapshot = toFlowSnapshot(flow);
    expect(snapshot.steps.map((step) => step.id)).toEqual(["s1", "s2", "s3", "orphan"]);
    expect(snapshot.steps[0]).toMatchObject({
      kind: "condition",
      conditionKind: "alt",
      branches: [{ label: "paid", next: "s2" }],
      next: "s3",
      title: null,
    });
    expect(snapshot.steps[1]).toMatchObject({ connectionId: "e1", isAsync: true });
  });
});
