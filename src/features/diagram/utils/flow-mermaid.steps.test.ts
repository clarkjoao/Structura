import { describe, expect, it } from "vitest";
import type { Component } from "../model/component.types";
import type { Connection } from "../model/connection.types";
import type { Flow, FlowStep } from "../model/flow.types";
import { parseMermaidToSteps, participantName, stepsToMermaid } from "./flow-mermaid";

const comp = (id: string, name: string, parentId: string | null = null, type = "system") =>
  ({ id, name, type, description: "", parentId }) as Component;
const conn = (id: string, sourceId: string, targetId: string, label = "calls") =>
  ({ id, sourceId, targetId, label }) as unknown as Connection;

const components = {
  web: comp("web", "Web App"),
  api: comp("api", "Api"),
  db: comp("db", "Database"),
};
const connections = {
  c1: conn("c1", "web", "api", "GET /x"),
  c2: conn("c2", "api", "db", "query"),
};

function flow(steps: FlowStep[], entry = steps[0]?.id): Flow {
  return {
    id: "f",
    name: "f",
    entryStepId: entry,
    steps: Object.fromEntries(steps.map((s) => [s.id, s])),
  } as unknown as Flow;
}

describe("participantName", () => {
  it("is undefined for an unknown element and the plain name for a root one", () => {
    expect(participantName("nope", components)).toBeUndefined();
    expect(participantName("web", components)).toBe("Web App");
  });

  it("does not loop on a parent cycle", () => {
    const cyc = {
      a: comp("a", "A", "b", "panel"),
      b: comp("b", "B", "a", "panel"),
    };
    expect(participantName("a", cyc)).toBeDefined();
  });
});

describe("stepsToMermaid details", () => {
  it("returns just the header for a flow with no entry step", () => {
    expect(stepsToMermaid(flow([], undefined), components, connections)).toBe("sequenceDiagram");
  });

  it("disambiguates participants whose initials collide", () => {
    const comps = { a: comp("a", "Billing Api"), b: comp("b", "Backend Api") };
    const conns = { c: conn("c", "a", "b") };
    const out = stepsToMermaid(
      flow([{ id: "s", type: "action", connectionId: "c" } as FlowStep]),
      comps,
      conns,
    );
    expect(out).toContain("participant BA as Billing Api");
    expect(out).toContain("participant BA2 as Backend Api");
    expect(out).toContain("BA->>BA2:");
  });

  it("falls back to P for a name with no letters or digits", () => {
    const comps = { a: comp("a", "!!!"), b: comp("b", "Real") };
    const out = stepsToMermaid(
      flow([{ id: "s", type: "action", connectionId: "c" } as FlowStep]),
      comps,
      { c: conn("c", "a", "b") },
    );
    expect(out).toContain("participant P as !!!");
  });

  it("emits description, payload and duration notes around a message", () => {
    const out = stepsToMermaid(
      flow([
        {
          id: "s",
          type: "action",
          connectionId: "c1",
          note: "  custom label  ",
          description: "why",
          payload: "{id}",
          duration: "20ms",
        } as FlowStep,
      ]),
      components,
      connections,
    );
    const lines = out.split("\n");
    expect(lines).toContain("  WA->>A: custom label");
    expect(lines).toContain("  Note over WA: why");
    expect(lines).toContain("  Note over WA,A: → {id}");
    expect(lines).toContain("  Note right of A: 20ms");
  });

  it("flips a response's participants and payload arrow", () => {
    const out = stepsToMermaid(
      flow([
        {
          id: "s",
          type: "action",
          connectionId: "c1",
          payloadDirection: "response",
          payload: "ok",
        } as FlowStep,
      ]),
      components,
      connections,
    );
    expect(out).toContain("A-->>WA: GET /x");
    // the note spans the connection's own order (requester first), whatever way the arrow runs
    expect(out).toContain("Note over WA,A: ← ok");
  });

  it("writes component-only steps as notes, preferring the note over the description", () => {
    const out = stepsToMermaid(
      flow([
        {
          id: "s1",
          type: "action",
          componentId: "db",
          note: "N",
          description: "D",
          payload: "p",
          payloadDirection: "response",
          duration: "1s",
          next: "s2",
        } as FlowStep,
        { id: "s2", type: "action", componentId: "db" } as FlowStep,
      ]),
      components,
      connections,
    );
    expect(out).toContain("Note over D: N");
    expect(out).not.toContain("Note over D: D");
    expect(out).toContain("Note over D: ← p");
    expect(out).toContain("Note right of D: 1s");
    // a step with neither note nor description writes nothing
    expect(out.match(/Note over D:/g)).toHaveLength(2);
  });

  it("writes a condition as a block with else separators and visits shared steps once", () => {
    const out = stepsToMermaid(
      flow([
        {
          id: "c",
          type: "condition",
          branches: [
            { label: "cached", nextId: "x" },
            { label: "miss", nextId: "x" },
          ],
        } as FlowStep,
        { id: "x", type: "action", componentId: "api", note: "once" } as FlowStep,
      ]),
      components,
      connections,
    );
    const lines = out.split("\n");
    expect(lines).toContain("  alt cached");
    expect(lines).toContain("  else miss");
    expect(lines.filter((l) => l.includes("once"))).toHaveLength(1);
    expect(lines[lines.length - 1]).toBe("  end");
  });

  it("stops on a cycle instead of looping", () => {
    const out = stepsToMermaid(
      flow([
        { id: "a", type: "action", componentId: "api", note: "x", next: "b" } as FlowStep,
        { id: "b", type: "action", componentId: "api", note: "y", next: "a" } as FlowStep,
      ]),
      components,
      connections,
    );
    expect(out.match(/Note over A: x/g)).toHaveLength(1);
  });

  it("ignores a step that points at a connection that no longer exists", () => {
    const out = stepsToMermaid(
      flow([{ id: "s", type: "action", connectionId: "gone" } as FlowStep]),
      components,
      connections,
    );
    expect(out).toBe("sequenceDiagram");
  });
});

describe("parseMermaidToSteps", () => {
  it("chains arrows and notes in order, resolving names case-insensitively", () => {
    const steps = parseMermaidToSteps(
      [
        "sequenceDiagram",
        "  web app ->> API: GET /x",
        "  Note over Database: slow query",
        "  Api->>Database: query",
      ].join("\n"),
      components,
      connections,
    );
    expect(Object.keys(steps)).toEqual(["parsed-0", "parsed-1", "parsed-2"]);
    expect(steps["parsed-0"]).toMatchObject({
      componentId: "web",
      connectionId: "c1",
      note: "GET /x",
    });
    expect(steps["parsed-1"]).toMatchObject({ componentId: "db", note: "slow query" });
    expect(steps["parsed-1"].connectionId).toBeUndefined();
    expect(steps["parsed-2"]).toMatchObject({ componentId: "api", connectionId: "c2" });
    expect(steps["parsed-0"].next).toBe("parsed-1");
    expect(steps["parsed-1"].next).toBe("parsed-2");
    expect(steps["parsed-2"].next).toBeUndefined();
  });

  it("keeps a message between unknown or unconnected participants without a connection", () => {
    const steps = parseMermaidToSteps(
      ["ghost ->> Api: hi", "Database ->> Web App: reverse"].join("\n"),
      components,
      connections,
    );
    expect(steps["parsed-0"]).toMatchObject({ componentId: undefined, connectionId: undefined });
    expect(steps["parsed-1"]).toMatchObject({ componentId: "db", connectionId: undefined });
  });

  it("skips lines it does not understand and returns nothing for empty input", () => {
    expect(parseMermaidToSteps("", components, connections)).toEqual({});
    const steps = parseMermaidToSteps(
      "sequenceDiagram\nparticipant A\nloop forever\nend",
      components,
      connections,
    );
    expect(steps).toEqual({});
  });
});
