import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseLLMResponse } from "./patch-parser";

function respond(patch: Record<string, unknown>, message = "m"): string {
  return JSON.stringify({ message, patch: { id: "p", description: "d", actions: [], ...patch } });
}

function actionsOf(raw: string) {
  const parsed = parseLLMResponse(raw);
  if (parsed.kind !== "patch" || !parsed.patch) throw new Error(`not a patch: ${parsed.kind}`);
  return parsed.patch.actions;
}

function tools(...toolCalls: Array<{ tool: string; parameters: Record<string, unknown> }>) {
  return actionsOf(respond({ toolCalls }));
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("write tool calls become actions", () => {
  it("maps add/remove/update node and add/remove edge, keeping the parameters as the payload", () => {
    const actions = tools(
      { tool: "add_node", parameters: { nodeType: "system", name: "A", parentId: null } },
      { tool: "update_node", parameters: { nodeId: "n1", patch: { name: "B" } } },
      { tool: "remove_node", parameters: { nodeId: "n1" } },
      { tool: "add_edge", parameters: { sourceId: "a", targetId: "b", label: "x" } },
      { tool: "remove_edge", parameters: { edgeId: "e1" } },
    );
    expect(actions.map((a) => a.type)).toEqual([
      "ADD_NODE",
      "UPDATE_NODE",
      "REMOVE_NODE",
      "ADD_EDGE",
      "REMOVE_EDGE",
    ]);
    expect(actions[0].payload).toEqual({ nodeType: "system", name: "A", parentId: null });
    expect(actions[1].payload).toEqual({ nodeId: "n1", patch: { name: "B" } });
  });

  it("drops an add_node with an unknown node type, in both the tool and the action forms", () => {
    const fromTool = tools({
      tool: "add_node",
      parameters: { nodeType: "banana", name: "A", parentId: null },
    });
    expect(fromTool).toEqual([]);

    const fromAction = actionsOf(
      respond({
        actions: [
          { type: "ADD_NODE", payload: { nodeType: "banana", name: "A", parentId: null } },
          { type: "ADD_NODE", payload: { nodeType: "system", name: "B", parentId: null } },
        ],
      }),
    );
    expect(fromAction).toHaveLength(1);
    expect((fromAction[0].payload as { name: string }).name).toBe("B");
  });

  it("keeps the model's own actions ahead of the ones converted from tool calls", () => {
    const actions = actionsOf(
      respond({
        actions: [{ type: "REMOVE_NODE", payload: { nodeId: "first" } }],
        toolCalls: [{ tool: "remove_node", parameters: { nodeId: "second" } }],
      }),
    );
    expect(actions.map((a) => (a.payload as { nodeId: string }).nodeId)).toEqual([
      "first",
      "second",
    ]);
  });

  it("filters out actions that are not objects with a string type and an object payload", () => {
    const actions = actionsOf(
      respond({
        actions: [
          null,
          "ADD_NODE",
          { type: 1, payload: {} },
          { type: "REMOVE_NODE" },
          { type: "REMOVE_NODE", payload: "x" },
          { type: "REMOVE_NODE", payload: { nodeId: "ok" } },
        ],
      }),
    );
    expect(actions).toEqual([{ type: "REMOVE_NODE", payload: { nodeId: "ok" } }]);
  });

  it("ignores tool calls that are malformed or unknown", () => {
    const actions = actionsOf(
      respond({
        toolCalls: [
          "add_node",
          { tool: "add_node" },
          { tool: 5, parameters: {} },
          { tool: "format_disk", parameters: {} },
        ],
      }),
    );
    expect(actions).toEqual([]);
  });
});

describe("insert_pattern", () => {
  it("rejects a missing or unknown pattern id", () => {
    expect(tools({ tool: "insert_pattern", parameters: {} })).toEqual([]);
    expect(tools({ tool: "insert_pattern", parameters: { patternId: "nope" } })).toEqual([]);
    expect(tools({ tool: "insert_pattern", parameters: { patternId: 7 } })).toEqual([]);
  });

  it("inserts a known pattern neutrally when the provider is unknown", () => {
    const [action] = tools({
      tool: "insert_pattern",
      parameters: { patternId: "sidecar", provider: "mars-cloud" },
    });
    expect(action).toEqual({ type: "INSERT_PATTERN", payload: { patternId: "sidecar" } });
  });
});

describe("journey tools", () => {
  it("requires a non-blank outline", () => {
    expect(tools({ tool: "add_journey_outline", parameters: { outline: "  " } })).toEqual([]);
    expect(tools({ tool: "add_journey_outline", parameters: {} })).toEqual([]);
    expect(tools({ tool: "revise_journey", parameters: { outline: "" } })).toEqual([]);
  });

  it("carries afterStepId only when it is a non-empty string", () => {
    const [withAfter, emptyAfter, numberAfter] = tools(
      { tool: "add_journey_outline", parameters: { outline: "A", afterStepId: "s1" } },
      { tool: "add_journey_outline", parameters: { outline: "A", afterStepId: "" } },
      { tool: "add_journey_outline", parameters: { outline: "A", afterStepId: 3 } },
    );
    expect(withAfter.payload).toEqual({ outline: "A", afterStepId: "s1" });
    expect(emptyAfter.payload).toEqual({ outline: "A" });
    expect(numberAfter.payload).toEqual({ outline: "A" });
  });

  it("maps revise_journey to a reviewed revision action", () => {
    expect(tools({ tool: "revise_journey", parameters: { outline: "A\nB" } })).toEqual([
      { type: "REVISE_JOURNEY", payload: { outline: "A\nB" } },
    ]);
  });
});

describe("catalog and read tools", () => {
  it("maps the parameterless tools", () => {
    expect(
      tools(
        { tool: "auto_layout", parameters: {} },
        { tool: "list_patterns", parameters: {} },
        { tool: "list_element_families", parameters: {} },
      ).map((a) => a.type),
    ).toEqual(["AUTO_LAYOUT", "LIST_PATTERNS", "LIST_ELEMENT_FAMILIES"]);
  });

  it("only logs get_tags, which the host answers itself, instead of appending an action", () => {
    expect(tools({ tool: "get_tags", parameters: {} })).toEqual([]);
  });

  it("needs a non-blank query for search_elements and keeps only well-typed filters", () => {
    expect(tools({ tool: "search_elements", parameters: { query: "   " } })).toEqual([]);
    expect(tools({ tool: "search_elements", parameters: { query: 1 } })).toEqual([]);
    const [action] = tools({
      tool: "search_elements",
      parameters: { query: "redis", familyId: "aws", categoryId: 4, limit: "ten" },
    });
    expect(action).toEqual({
      type: "SEARCH_ELEMENTS",
      payload: { query: "redis", familyId: "aws", categoryId: undefined, limit: undefined },
    });
    const [limited] = tools({
      tool: "search_elements",
      parameters: { query: "redis", limit: 5 },
    });
    expect((limited.payload as { limit: number }).limit).toBe(5);
  });
});

describe("recovering a response the model wrapped in prose", () => {
  const envelope = JSON.stringify({ message: "hi", patch: null });

  it("extracts the JSON object from surrounding text", () => {
    const parsed = parseLLMResponse(`Sure! Here you go:\n${envelope}\nHope that helps.`);
    expect(parsed).toEqual({ kind: "patch", message: "hi", patch: null });
  });

  it("extracts a fenced block that sits in the middle of the text", () => {
    const parsed = parseLLMResponse(`Here:\n\`\`\`json\n${envelope}\n\`\`\`\nDone.`);
    expect(parsed).toEqual({ kind: "patch", message: "hi", patch: null });
  });

  it("recognises analysis mode inside prose", () => {
    const analysis = JSON.stringify({ mode: "analysis", message: "x", findings: [] });
    expect(parseLLMResponse(`Result: ${analysis}`).kind).toBe("analysis");
  });

  it("treats a patch whose actions are not a list as a message with no patch", () => {
    const parsed = parseLLMResponse(
      JSON.stringify({ message: "hm", patch: { id: "p", description: "d", actions: "oops" } }),
    );
    expect(parsed).toEqual({ kind: "patch", message: "hm", patch: null });
  });

  it("rejects an envelope with the wrong field types and falls back to plain text", () => {
    const raw = JSON.stringify({ message: 5, patch: "x" });
    const parsed = parseLLMResponse(raw);
    expect(parsed.kind).toBe("text");
  });

  it("returns prose that has no JSON as it is", () => {
    expect(parseLLMResponse("  just words  ")).toEqual({ kind: "text", message: "just words" });
  });

  it("keeps a message that merely looks like JSON when it does not parse", () => {
    const parsed = parseLLMResponse(JSON.stringify({ message: "{not really json}", patch: null }));
    expect(parsed).toEqual({ kind: "patch", message: "{not really json}", patch: null });
  });
});
