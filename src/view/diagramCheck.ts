import type { Diagram } from "@/features/diagram";

/** What a host did wrong, or what broke while drawing: the shape `onError` receives. */
export interface StructuraViewError {
  kind: "invalid-diagram" | "render";
  message: string;
  cause?: unknown;
}

/** The outcome of `validateDiagram`: the diagram, typed, or every problem found (at most 20). */
export type DiagramValidation =
  | { readonly ok: true; readonly diagram: Diagram }
  | { readonly ok: false; readonly problems: readonly string[] };

const MAX_PROBLEMS = 20;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): boolean =>
  typeof value === "number" && Number.isFinite(value);

/**
 * Everything wrong with `input` as something the canvas draws, empty when it is a diagram: an
 * object with its model (`snapshot.components`, `snapshot.connections`) and its layout
 * (`nodeLayouts`, `edgeLayouts`). It checks structure, the shape a render needs, and stops at 20
 * findings. The schema's version and migrations belong to whoever produced the JSON, and a
 * component with no layout is not an error: that element is simply not placed.
 */
export function diagramProblems(input: unknown): string[] {
  const problems: string[] = [];
  const report = (problem: string): boolean => {
    problems.push(problem);
    return problems.length >= MAX_PROBLEMS;
  };
  if (!isRecord(input)) return ["expected an object"];

  const snapshot = input["snapshot"];
  if (!isRecord(snapshot)) {
    report("`snapshot` is missing");
  } else {
    for (const key of ["components", "connections"] as const) {
      const part = snapshot[key];
      if (!isRecord(part)) {
        if (report(`\`snapshot.${key}\` is missing`)) return problems;
        continue;
      }
      for (const [id, value] of Object.entries(part)) {
        const where = `\`snapshot.${key}.${id}\``;
        if (!isRecord(value)) {
          if (report(`${where} is not an object`)) return problems;
        } else if (key === "components" && typeof value["type"] !== "string") {
          if (report(`${where} has no \`type\``)) return problems;
        } else if (
          key === "connections" &&
          (typeof value["sourceId"] !== "string" || typeof value["targetId"] !== "string")
        ) {
          if (report(`${where} has no \`sourceId\` or \`targetId\``)) return problems;
        }
      }
    }
  }

  const nodeLayouts = input["nodeLayouts"];
  if (!isRecord(nodeLayouts)) {
    if (report("`nodeLayouts` is missing")) return problems;
  } else {
    for (const [id, layout] of Object.entries(nodeLayouts)) {
      if (!isRecord(layout) || !isFiniteNumber(layout["x"]) || !isFiniteNumber(layout["y"])) {
        if (report(`\`nodeLayouts.${id}\` has no numeric \`x\` and \`y\``)) return problems;
      }
    }
  }

  const edgeLayouts = input["edgeLayouts"];
  if (!isRecord(edgeLayouts)) {
    report("`edgeLayouts` is missing");
  } else {
    for (const [id, layout] of Object.entries(edgeLayouts)) {
      if (!isRecord(layout) && report(`\`edgeLayouts.${id}\` is not an object`)) return problems;
    }
  }
  return problems;
}

/** Whether `input` is a diagram the canvas can draw: the guard behind `validateDiagram`. */
export function isDiagram(input: unknown): input is Diagram {
  return diagramProblems(input).length === 0;
}

/**
 * For a host to call before it sends a diagram: the typed diagram, or what is wrong with it, so a
 * bad payload is caught where it is made and not by the viewer's error message. The viewer runs
 * the same check on whatever it is given.
 */
export function validateDiagram(input: unknown): DiagramValidation {
  if (isDiagram(input)) return { ok: true, diagram: input };
  return { ok: false, problems: diagramProblems(input) };
}
