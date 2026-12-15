import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { BridgeError, type Bridge } from "./bridge.js";
import type { BridgeProblem, BridgeRenderResult } from "./protocol.js";

/**
 * The MCP tools (ADR-0016). Each forwards one request to the Structura tab; none knows a
 * language. The descriptions are the agent's workflow: read the guide, validate, render, look.
 */

type ToolResult = {
  content: Array<
    { type: "text"; text: string } | { type: "image"; data: string; mimeType: string }
  >;
  isError?: boolean;
};

const KIND_DESCRIPTION =
  'Read the text as a diagram kind instead of a language (pass language "mermaid"; it is not used). guided: a journey as swimlane-beta (lanes and phases) or journey. value-stream: lines "Supplier: X", "Step | CT 2h | WT 1d | C&A 95%", "Customer: Y", drawn with the lead time and flow efficiency. context-map: lines "Orders [Sales]" and "Orders -> Billing : Customer/Supplier" (DDD patterns).';

const text = (value: string, isError = false): ToolResult => ({
  content: [{ type: "text", text: value }],
  ...(isError ? { isError: true } : {}),
});

function notConnected(bridge: Bridge): ToolResult {
  return text(
    [
      "Structura is not connected. Ask the user to open this link in the browser where they use",
      "Structura (it pairs that tab with this session; nothing leaves their machine):",
      "",
      bridge.pairingUrl,
      "",
      "Then call the tool again.",
    ].join("\n"),
    true,
  );
}

/** Runs a bridge call and turns failures into a tool error the agent can act on. */
async function run(bridge: Bridge, body: () => Promise<ToolResult>): Promise<ToolResult> {
  if (!bridge.connected) return notConnected(bridge);
  try {
    return await body();
  } catch (error) {
    if (
      error instanceof BridgeError &&
      (error.code === "not_connected" || error.code === "disconnected")
    ) {
      return notConnected(bridge);
    }
    const message = error instanceof Error ? error.message : String(error);
    const code = error instanceof BridgeError ? ` (${error.code})` : "";
    return text(`Structura could not do it${code}: ${message}`, true);
  }
}

export function formatProblems(problems: readonly BridgeProblem[]): string {
  if (problems.length === 0) return "No problems.";
  return problems
    .map((p) => {
      const where = p.line ? `line ${p.line}${p.column ? `:${p.column}` : ""} ` : "";
      const hint = p.hint ? `\n    fix: ${p.hint}` : "";
      return `- ${p.severity.toUpperCase()} ${p.code} ${where}— ${p.message}${hint}`;
    })
    .join("\n");
}

function formatRender(result: BridgeRenderResult): string {
  const errors = result.problems.filter((p) => p.severity === "error");
  const lines = [
    errors.length > 0
      ? `Nothing was drawn in "${result.diagramName}" (${result.diagramId}): the text has errors.`
      : `Drew into "${result.diagramName}" (${result.diagramId}): ${result.added.elements} elements, ${result.added.connections} connections, ${result.added.flows} flows. It is open in the user's tab, laid out, as one undo step.`,
  ];
  if (result.proposal) {
    lines.push(
      "",
      "It is a PROPOSAL: the elements are marked in the user's tab with Keep and Discard, and the user decides. Tell them it awaits their review; do not draw it again if they have not answered.",
    );
  }
  if (result.problems.length > 0) lines.push("", "Problems:", formatProblems(result.problems));
  if (result.warnings.length > 0)
    lines.push("", "Warnings:", ...result.warnings.map((w) => `- ${w}`));
  if (errors.length === 0) {
    lines.push("", "Check it with structura_screenshot before telling the user it is done.");
  }
  return lines.join("\n");
}

export function registerTools(server: McpServer, bridge: Bridge): void {
  server.registerTool(
    "structura_status",
    {
      title: "Structura connection",
      description:
        "Whether a Structura tab is connected, and the link that connects one. Call this first; if it is not connected, show the user the link.",
      annotations: { readOnlyHint: true },
    },
    async () => (bridge.connected ? text("A Structura tab is connected.") : notConnected(bridge)),
  );

  server.registerTool(
    "structura_list_languages",
    {
      title: "Languages Structura draws",
      description:
        "The text languages Structura reads (Mermaid, and plugins such as opscr). Pick one, read its guide with structura_get_guide, then write text in it.",
      annotations: { readOnlyHint: true },
    },
    async () =>
      run(bridge, async () => {
        const languages = await bridge.call("languages.list", {});
        return text(
          languages
            .map(
              (l) =>
                `- ${l.id} — ${l.label} (.${l.extensions.join(", .")})${l.canParse ? "" : " [cannot draw]"}${l.canSerialize ? " [can export]" : ""}`,
            )
            .join("\n"),
        );
      }),
  );

  server.registerTool(
    "structura_get_guide",
    {
      title: "How to write a language",
      description:
        "The guide for one language: what Structura reads, what each construct becomes, examples and limits. Read it before writing text in that language.",
      inputSchema: { language: z.string().describe("A language id from structura_list_languages") },
      annotations: { readOnlyHint: true },
    },
    async ({ language }) =>
      run(bridge, async () => text((await bridge.call("languages.guide", { language })).guide)),
  );

  server.registerTool(
    "structura_validate",
    {
      title: "Validate text",
      description:
        "Checks text in a language without drawing it. Returns problems with a stable code, the line and a fix. Fix every error and validate again before rendering.",
      inputSchema: {
        language: z.string(),
        text: z.string().describe("The whole text, e.g. a Mermaid block"),
        kind: z
          .enum(["guided", "context-map", "value-stream"])
          .optional()
          .describe(KIND_DESCRIPTION),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ language, text: body, kind }) =>
      run(bridge, async () => {
        const { problems } = await bridge.call("languages.validate", {
          language,
          text: body,
          ...(kind ? { kind } : {}),
        });
        return text(formatProblems(problems));
      }),
  );

  server.registerTool(
    "structura_list_diagrams",
    {
      title: "Diagrams in the workspace",
      description: "The user's diagrams: id, name, folder and size, and which one is open.",
      annotations: { readOnlyHint: true },
    },
    async () =>
      run(bridge, async () => {
        const diagrams = await bridge.call("diagrams.list", {});
        if (diagrams.length === 0) return text("The workspace has no diagrams.");
        return text(
          diagrams
            .map(
              (d) =>
                `- ${d.id} — ${d.name}${d.folder ? ` (in ${d.folder})` : ""}: ${d.elements} elements, ${d.connections} connections, ${d.flows} flows${d.open ? " [open]" : ""}`,
            )
            .join("\n"),
        );
      }),
  );

  server.registerTool(
    "structura_get_diagram",
    {
      title: "Read a diagram",
      description:
        "A diagram's elements (id, type, name, parent, technology, catalog service), connections and flows. Pass `as` with a language that can export to also get it as text.",
      inputSchema: {
        id: z.string(),
        as: z.string().optional().describe("A language id to also write the diagram in"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ id, as }) =>
      run(bridge, async () => {
        const diagram = await bridge.call("diagrams.get", { id, ...(as ? { as } : {}) });
        return text(JSON.stringify(diagram, null, 2));
      }),
  );

  server.registerTool(
    "structura_render",
    {
      title: "Draw text in Structura",
      description: [
        "Draws text in a language into a diagram in the user's open Structura tab: validated first (nothing changes on errors), added as one undo step, laid out, and opened.",
        "Give newDiagramName to create a diagram, or diagramId to add to an existing one; with neither, it adds to the diagram that is open.",
        "Prefer several focused diagrams (context, containers, a deployment, a sequence per flow) over one large one.",
        'review: "propose" leaves what you draw marked with Keep / Discard for the user to decide; the default draws it directly. The user may require review for everything, and then every render is a proposal.',

        'For a business process or a journey, pass kind: "guided" with a swimlane-beta text: it is drawn as a journey with lanes and phases instead of a flowchart (validate it with the same kind).',
        'For a value stream (lean, with cycle and wait times), pass kind: "value-stream"; for a DDD context map, kind: "context-map". Their texts are in the kind parameter\'s description; validate with the same kind.',
        "Afterwards, look at it with structura_screenshot.",
      ].join(" "),
      inputSchema: {
        language: z.string(),
        text: z.string(),
        diagramId: z.string().optional(),
        newDiagramName: z.string().optional(),
        review: z
          .enum(["propose", "apply"])
          .optional()
          .describe(
            "propose: leave it for the user to Keep or Discard. apply (default): draw it directly. The user's own setting can force propose.",
          ),
        kind: z
          .enum(["guided", "context-map", "value-stream"])
          .optional()
          .describe(KIND_DESCRIPTION),
      },
    },
    async ({ language, text: body, diagramId, newDiagramName, kind, review }) =>
      run(bridge, async () => {
        const result = await bridge.call("diagrams.render", {
          language,
          text: body,
          ...(diagramId ? { diagramId } : {}),
          ...(newDiagramName ? { newDiagramName } : {}),
          ...(kind ? { kind } : {}),
          ...(review ? { review } : {}),
        });
        const failed = result.problems.some((p) => p.severity === "error");
        return text(formatRender(result), failed);
      }),
  );

  server.registerTool(
    "structura_export",
    {
      title: "Write a diagram as text",
      description:
        "A diagram written in a language that can export (see structura_list_languages).",
      inputSchema: { id: z.string(), language: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ id, language }) =>
      run(bridge, async () => text((await bridge.call("diagrams.export", { id, language })).text)),
  );

  server.registerTool(
    "structura_add_icon",
    {
      title: "Add an icon",
      description: [
        "Adds an SVG icon to the user's icon library, for a system with no catalog service (the organisation's own platforms, a vendor product).",
        'Then reference it by name: icon:<name> in an architecture-beta service (service cb(icon:core-banking)[Core Banking]) or $sprite="icon:<name>" on a C4 element.',
        "The SVG is sanitized (no scripts, no external references) and must be at most 64 KB; keep it simple and square. Add-only: a name already in the library returns the existing icon unchanged.",
      ].join(" "),
      inputSchema: {
        name: z.string().describe("Short, kebab-case: core-banking"),
        svg: z.string().describe("The SVG markup, starting with <svg"),
      },
    },
    async ({ name, svg }) =>
      run(bridge, async () => {
        const icon = await bridge.call("icons.add", { name, svg });
        return text(
          icon.created
            ? `Added the icon "${icon.name}". Reference it as icon:${icon.name}.`
            : `The library already has an icon named "${icon.name}"; it was kept as it is. Reference it as icon:${icon.name}, or add yours under another name.`,
        );
      }),
  );

  server.registerTool(
    "structura_screenshot",
    {
      title: "Look at a diagram",
      description:
        "A PNG of the whole diagram as the user sees it (it is opened in their tab). Use it to check layout, overlaps and missing pieces after rendering.",
      inputSchema: { id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) =>
      run(bridge, async () => {
        const { png } = await bridge.call("diagrams.screenshot", { id });
        return { content: [{ type: "image", data: png, mimeType: "image/png" }] };
      }),
  );
}
