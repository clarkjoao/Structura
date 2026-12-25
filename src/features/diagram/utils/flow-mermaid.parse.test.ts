import { describe, expect, it } from "vitest";
import type { Component } from "../model/component.types";
import type { Connection } from "../model/connection.types";
import { parseMermaidToSteps } from "./flow-mermaid";

const component = (id: string, name: string) => ({ id, name }) as unknown as Component;
const connection = (id: string, sourceId: string, targetId: string) =>
  ({ id, sourceId, targetId }) as unknown as Connection;

const components = {
  api: component("api", "API"),
  db: component("db", "DB"),
  gw: component("gw", "api-gateway"),
  mx: component("mx", "my-x-service"),
};
const connections = { c1: connection("c1", "api", "db"), c2: connection("c2", "db", "api") };

const first = (text: string) =>
  Object.values(parseMermaidToSteps(text, components, connections))[0];

describe("parseMermaidToSteps — arrows", () => {
  it.each(["->>", "->", "-->>", "-->", "-x", "--x", "-)", "--)"])("reads %s", (arrow) => {
    const step = first(`API${arrow}DB: ping`);
    expect(step).toMatchObject({ componentId: "api", connectionId: "c1", note: "ping" });
  });

  it("does not leave a dash on the source name (the arrow stepsToMermaid writes for replies)", () => {
    const step = first("DB-->>API: pago");
    expect(step).toMatchObject({ componentId: "db", connectionId: "c2" });
  });

  it("ignores an activation marker before the target", () => {
    expect(first("API->>+DB: query")).toMatchObject({ connectionId: "c1" });
    expect(first("DB-->>-API: rows")).toMatchObject({ connectionId: "c2" });
  });

  it("keeps a dash inside a name", () => {
    expect(first("api-gateway->>API: forward")).toMatchObject({ componentId: "gw" });
    expect(first("my-x-service->>API: hi")).toMatchObject({ componentId: "mx" });
  });
});

describe("parseMermaidToSteps — aliases", () => {
  it("resolves a participant alias to the component it stands for", () => {
    const steps = Object.values(
      parseMermaidToSteps(
        [
          "participant p1 as API",
          "participant p2 as DB",
          "p1->>p2: ping",
          "Note over p2: warm",
        ].join("\n"),
        components,
        connections,
      ),
    );
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ componentId: "api", connectionId: "c1" });
    expect(steps[1]).toMatchObject({ componentId: "db", note: "warm" });
  });
});
