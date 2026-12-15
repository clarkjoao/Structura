import type { DirectTransport } from "@/features/host-api/direct";
import type { AgentTool, ToolOutcome } from "./run-turn";
import { formatProblems, formatRender } from "./format";
import { MODEL_IMAGE_MAX, rasterize } from "./image";

/**
 * The chat's tools (ADR-0018): the host API under the names the MCP server uses, so the
 * `structura-architect` skill works unchanged in both. Each is one request to the host API over the
 * direct transport; none knows a language. A failure is thrown and the turn runner returns it to the
 * model as an error result. `structura_render` is always a proposal: what the chat draws awaits the
 * user's Keep or Discard.
 */

export interface ChatToolDeps {
  transport: DirectTransport;
  /** The diagram open in the tab, for `structura_status`. */
  activeDiagram: () => { id: string; name: string } | null;
}

const text = (value: string): ToolOutcome => ({ content: [{ type: "text", text: value }] });
const string = (description: string) => ({ type: "string", description });
const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
});
const KINDS = ["guided", "context-map", "value-stream"] as const;
const KIND = {
  type: "string",
  enum: [...KINDS],
  description:
    'Read the text as a diagram kind instead of a language (pass language "mermaid"; it is not used). guided: a journey as swimlane-beta (lanes and phases) or journey. value-stream: lines "Supplier: X", "Step | CT 2h | WT 1d | C&A 95%", "Customer: Y", drawn with the lead time and flow efficiency. context-map: lines "Orders [Sales]" and "Orders -> Billing : Customer/Supplier" (DDD patterns).',
};

/** The kind an agent named, when it is one the chat knows. */
const kindArg = (value: unknown): { kind: (typeof KINDS)[number] } | Record<string, never> =>
  KINDS.find((kind) => kind === value) ? { kind: value as (typeof KINDS)[number] } : {};

/** The names the skill may use; a test keeps them equal to the MCP server's. */
export const CHAT_TOOL_NAMES = [
  "structura_status",
  "structura_list_languages",
  "structura_get_guide",
  "structura_validate",
  "structura_list_diagrams",
  "structura_get_diagram",
  "structura_render",
  "structura_export",
  "structura_add_icon",
  "structura_screenshot",
] as const;

export function createChatTools({ transport, activeDiagram }: ChatToolDeps): AgentTool[] {
  const call = (
    name: (typeof CHAT_TOOL_NAMES)[number],
    description: string,
    inputSchema: Record<string, unknown>,
    run: AgentTool["run"],
  ): AgentTool => ({ spec: { name, description, inputSchema }, run });
  const empty = object({});

  return [
    call(
      "structura_status",
      "Where you are: this chat runs inside Structura, so it is always connected. Returns the diagram the user has open.",
      empty,
      async () => {
        const open = activeDiagram();
        return text(
          open
            ? `Connected: you are inside the user's Structura. The open diagram is "${open.name}" (${open.id}).`
            : "Connected: you are inside the user's Structura. No diagram is open.",
        );
      },
    ),

    call(
      "structura_list_languages",
      "The text languages Structura reads (Mermaid, and plugins such as opscr). Pick one, read its guide with structura_get_guide, then write text in it.",
      empty,
      async () => {
        const languages = await transport.request("languages.list", {});
        return text(
          languages
            .map(
              (l) =>
                `- ${l.id} — ${l.label} (.${l.extensions.join(", .")})${l.canParse ? "" : " [cannot draw]"}${l.canSerialize ? " [can export]" : ""}`,
            )
            .join("\n"),
        );
      },
    ),

    call(
      "structura_get_guide",
      "The guide for one language: what Structura reads, what each construct becomes, examples and limits. Read it before writing text in that language.",
      object({ language: string("A language id from structura_list_languages") }, ["language"]),
      async (args) =>
        text(
          (await transport.request("languages.guide", { language: args["language"] as string }))
            .guide,
        ),
    ),

    call(
      "structura_validate",
      "Checks text in a language without drawing it. Returns problems with a stable code, the line and a fix. Fix every error and validate again before rendering.",
      object(
        {
          language: string("A language id"),
          text: string("The whole text, e.g. a Mermaid block"),
          kind: KIND,
        },
        ["language", "text"],
      ),
      async (args) => {
        const { problems } = await transport.request("languages.validate", {
          language: args["language"] as string,
          text: args["text"] as string,
          ...kindArg(args["kind"]),
        });
        return text(formatProblems(problems));
      },
    ),

    call(
      "structura_list_diagrams",
      "The user's diagrams: id, name, folder and size, and which one is open.",
      empty,
      async () => {
        const diagrams = await transport.request("diagrams.list", {});
        if (diagrams.length === 0) return text("The workspace has no diagrams.");
        return text(
          diagrams
            .map(
              (d) =>
                `- ${d.id} — ${d.name}${d.folder ? ` (in ${d.folder})` : ""}: ${d.elements} elements, ${d.connections} connections, ${d.flows} flows${d.open ? " [open]" : ""}`,
            )
            .join("\n"),
        );
      },
    ),

    call(
      "structura_get_diagram",
      "A diagram's elements (id, type, name, parent, technology, catalog service), connections and flows. Pass `as` with a language that can export to also get it as text.",
      object(
        { id: string("A diagram id"), as: string("A language id to also write the diagram in") },
        ["id"],
      ),
      async (args) => {
        const diagram = await transport.request("diagrams.get", {
          id: args["id"] as string,
          ...(typeof args["as"] === "string" && args["as"] ? { as: args["as"] } : {}),
        });
        return text(JSON.stringify(diagram, null, 2));
      },
    ),

    call(
      "structura_render",
      [
        "Draws text in a language into a diagram in the user's open Structura: validated first (nothing changes on errors), laid out, and opened. It is left as a PROPOSAL for the user to Keep or Discard.",
        "Give newDiagramName to create a diagram, or diagramId to add to an existing one; with neither, it adds to the diagram that is open.",
        "Prefer several focused diagrams (context, containers, a deployment, a sequence per flow) over one large one.",
        'For a business process or a journey, pass kind: "guided" with a swimlane-beta text: it is drawn as a journey with lanes and phases instead of a flowchart (validate it with the same kind).',
        'For a value stream (lean, with cycle and wait times), pass kind: "value-stream"; for a DDD context map, kind: "context-map". Their texts are in the kind parameter\'s description; validate with the same kind.',
        "Afterwards, look at it with structura_screenshot.",
      ].join(" "),
      object(
        {
          language: string("A language id"),
          text: string("The whole text"),
          diagramId: string("An existing diagram to add to"),
          newDiagramName: string("The name of a new diagram"),
          kind: KIND,
        },
        ["language", "text"],
      ),
      async (args) => {
        const result = await transport.request("diagrams.render", {
          language: args["language"] as string,
          text: args["text"] as string,
          ...(typeof args["diagramId"] === "string" && args["diagramId"]
            ? { diagramId: args["diagramId"] }
            : {}),
          ...(typeof args["newDiagramName"] === "string" && args["newDiagramName"]
            ? { newDiagramName: args["newDiagramName"] }
            : {}),
          ...kindArg(args["kind"]),
          // What the chat draws is always the user's to keep or discard.
          review: "propose",
        });
        const failed = result.problems.some((p) => p.severity === "error");
        return {
          ...text(formatRender(result)),
          ...(failed ? { isError: true } : {}),
          ...(result.proposal ? { proposalId: result.proposal.suggestionId } : {}),
        };
      },
    ),

    call(
      "structura_export",
      "A diagram written in a language that can export (see structura_list_languages).",
      object({ id: string("A diagram id"), language: string("A language id") }, ["id", "language"]),
      async (args) =>
        text(
          (
            await transport.request("diagrams.export", {
              id: args["id"] as string,
              language: args["language"] as string,
            })
          ).text,
        ),
    ),

    call(
      "structura_add_icon",
      [
        "Adds an SVG icon to the user's icon library, for a system with no catalog service (the organisation's own platforms, a vendor product).",
        'Then reference it by name: icon:<name> in an architecture-beta service (service cb(icon:core-banking)[Core Banking]) or $sprite="icon:<name>" on a C4 element.',
        "The SVG is sanitized (no scripts, no external references) and must be at most 64 KB; keep it simple and square. Add-only: a name already in the library returns the existing icon unchanged.",
      ].join(" "),
      object(
        {
          name: string("Short, kebab-case: core-banking"),
          svg: string("The SVG markup, starting with <svg"),
        },
        ["name", "svg"],
      ),
      async (args) => {
        const icon = await transport.request("icons.add", {
          name: args["name"] as string,
          svg: args["svg"] as string,
        });
        return text(
          icon.created
            ? `Added the icon "${icon.name}". Reference it as icon:${icon.name}.`
            : `The library already has an icon named "${icon.name}"; it was kept as it is. Reference it as icon:${icon.name}, or add yours under another name.`,
        );
      },
    ),

    call(
      "structura_screenshot",
      "A PNG of the whole diagram as the user sees it (it is opened in their tab). Use it to check layout, overlaps and missing pieces after rendering.",
      object({ id: string("A diagram id") }, ["id"]),
      async (args, { images }) => {
        const { png } = await transport.request("diagrams.screenshot", {
          id: args["id"] as string,
        });
        // The capture is transparent and may be huge: the model gets it flat on white and sized.
        const original = { mediaType: "image/png", data: png };
        const image = images
          ? ((await rasterize(original, { max: MODEL_IMAGE_MAX, quality: 0.85 })) ?? original)
          : null;
        return image
          ? { content: [{ type: "image", ...image }] }
          : text(
              "A screenshot was taken, but this model cannot read images. Check the drawing with structura_get_diagram instead.",
            );
      },
    ),
  ];
}
