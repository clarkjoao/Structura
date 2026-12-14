import i18n from "@/infrastructure/i18n/i18n";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import type { Diagram } from "@/features/diagram";
import { toDiagramSnapshot } from "@/features/plugins/snapshots";
import { getLanguage } from "@/features/languages/registry";
import { listLanguages, readGuide, validateText } from "@/features/languages/service";
import { resolveLanguageText } from "@/features/languages/text";
import type { LanguageProblem, LanguageText } from "@/features/languages/language.types";
import { importLanguageText } from "@/features/canvas/chrome/languageTextPaste";
import { applyKindTextBuild, buildKindText } from "@/features/canvas/chrome/kindTextCapture";
import { useCanvasSelectionStore } from "@/features/canvas/hooks/useCanvasSelectionStore";
import { getDiagramKind } from "@/features/diagram-kinds/registry";
import { kindCommandContextFor } from "@/features/diagram-kinds/context";
import { kindTextCaptureFor } from "@/features/diagram-kinds/textCapture";
import type { KindText, KindTextCapture, KindTextError } from "@/features/diagram-kinds/kind.types";
import type { DiagramModel } from "@/features/diagram/model/diagram.types";
import { useIconStore } from "@/features/diagram/store/icon-store";
import { sanitizeSvg } from "@/features/canvas/utils/svg.sanitizer";
import { generateIconId, normalizeSvgForStorage } from "@/features/canvas/utils/svg.utils";
import { BridgeRequestError, type BridgeHandlers } from "./client";
import { waitForCanvas } from "./capture";
import type { BridgeDiagram, BridgeProblem, BridgeRenderResult, ReviewMode } from "./protocol";
import { idsAddedSince, idsOf, proposeAdded, reviewModeFor } from "./proposal";

/**
 * What the tab does for an agent (ADR-0016), through the app's public entries only: the language
 * service, the store's actions, the plugin snapshot, the import path shared with paste and the
 * Import modal, and the canvas capture. Adds and reads; never deletes or edits what exists.
 */

/** Agents read English (ADR-0015): labels and problem messages are resolved in `en`. */
const english = (text: LanguageText) =>
  resolveLanguageText(text, (key, values) => i18n.t(key, { ...values, lng: "en" }), "en");

function toBridgeProblem(problem: LanguageProblem): BridgeProblem {
  return {
    code: problem.code,
    severity: problem.severity,
    ...(problem.line !== undefined ? { line: problem.line } : {}),
    ...(problem.column !== undefined ? { column: problem.column } : {}),
    message: english(problem.message),
    ...(problem.hint ? { hint: english(problem.hint) } : {}),
  };
}

function requireText(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new BridgeRequestError("invalid", `${name} is required.`);
  }
  return value;
}

function requireLanguage(id: unknown) {
  const language = getLanguage(requireText(id, "language"));
  if (!language) {
    throw new BridgeRequestError(
      "not_found",
      `No language "${String(id)}". Known: ${listLanguages()
        .map((l) => l.id)
        .join(", ")}.`,
    );
  }
  return language;
}

function requireDiagram(id: unknown): Diagram {
  const diagram = useDiagramStore.getState().diagrams[requireText(id, "id")];
  if (!diagram) throw new BridgeRequestError("not_found", `No diagram "${String(id)}".`);
  return diagram;
}

/**
 * Opens a diagram in the tab, as the user would, and waits until it is the active one on screen.
 *
 * Navigating first matters: the workspace page makes the active diagram follow its URL, so an
 * `openDiagram` done before the route changes is reverted by the page still showing the old id —
 * and an import that follows lands in the previous diagram. Found rendering several views in a row.
 */
async function show(
  diagramId: string,
  navigate: (path: string) => void,
  navigates: boolean,
): Promise<void> {
  // An embed has one diagram and no routes: opening it is selecting it.
  if (!navigates) {
    useDiagramStore.getState().openDiagram(diagramId);
    return;
  }
  const path = `/model/${diagramId}`;
  if (window.location.pathname !== path) navigate(path);
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const routed = window.location.pathname === path;
    if (routed && useDiagramStore.getState().activeDiagramId === diagramId) return;
    if (routed) useDiagramStore.getState().openDiagram(diagramId);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new BridgeRequestError("failed", "The diagram did not open in the tab.");
}

/** A kind's text in English, for the agent. */
function englishKindText(text: KindText, values?: Record<string, string | number>): string {
  if ("key" in text) return i18n.t(text.key, { ...values, lng: "en" });
  return typeof text.text === "string" ? text.text : (text.text.en ?? "");
}

/** `diagramKinds.guided.outline.errors.unknownEdgeTarget` → `KIND_GUIDED_UNKNOWN_EDGE_TARGET`. */
function kindProblemCode(kindId: string, text: KindText): string {
  const last = "key" in text ? (text.key.split(".").pop() ?? "error") : "error";
  const snake = (word: string) =>
    word
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .toUpperCase();
  return `KIND_${snake(kindId)}_${snake(last)}`;
}

function kindProblems(kindId: string, errors: readonly KindTextError[]): BridgeProblem[] {
  return errors.map((error) => ({
    code: kindProblemCode(kindId, error.message),
    severity: "error",
    line: error.line,
    message: englishKindText(error.message, error.values),
  }));
}

/** The kind an agent asked for, with the text reader rendering through it needs. */
function requireTextKind(kindId: unknown): { id: string; capture: KindTextCapture } {
  const id = requireText(kindId, "kind");
  const descriptor = getDiagramKind(id);
  if (!descriptor) throw new BridgeRequestError("not_found", `No diagram kind "${id}".`);
  if (!descriptor.textCapture) {
    throw new BridgeRequestError("unsupported", `The ${id} kind does not read text.`);
  }
  return { id: descriptor.id, capture: descriptor.textCapture };
}

/** An empty diagram of a kind, outside the store: what a validation builds against. */
function scratchDiagram(kindId: string): DiagramModel {
  return {
    id: "agent-validate",
    name: "",
    level: "context",
    createdAt: 0,
    updatedAt: 0,
    snapshot: { components: {}, connections: {}, flows: {}, iconLibrary: {} },
    nodeLayouts: {},
    edgeLayouts: {},
    kind: kindId,
  };
}

/** The largest SVG an agent may add, in UTF-16 code units of its markup. */
export const AGENT_ICON_MAX_CHARS = 64 * 1024;
const ICON_NAME_MAX = 60;

/**
 * Adds an agent's SVG to the icon library (ADR-0017), under the rules a user's upload follows:
 * the markup is sanitized and only the sanitized markup is kept. Add-only: an icon already named
 * so (case-insensitive) is returned as it is, never replaced.
 */
function addAgentIcon(name: unknown, svg: unknown): { id: string; name: string; created: boolean } {
  const label = requireText(name, "name").trim();
  if (label.length > ICON_NAME_MAX) {
    throw new BridgeRequestError("invalid", `name is longer than ${ICON_NAME_MAX} characters.`);
  }
  const markup = requireText(svg, "svg");
  if (markup.length > AGENT_ICON_MAX_CHARS) {
    throw new BridgeRequestError("invalid", "svg is larger than 64 KB; simplify the icon.");
  }
  const icons = useIconStore.getState().icons;
  const taken = Object.values(icons).find(
    (icon) => icon.name.trim().toLowerCase() === label.toLowerCase(),
  );
  if (taken) return { id: taken.id, name: taken.name, created: false };
  const clean = sanitizeSvg(markup);
  if (clean === null) {
    throw new BridgeRequestError("invalid", "svg is not an SVG image Structura can keep.");
  }
  const id = generateIconId();
  useIconStore.getState().addIcon({
    id,
    name: label,
    source: { kind: "svg", svgContent: normalizeSvgForStorage(clean) },
    createdAt: Date.now(),
    usageCount: 0,
  });
  return { id, name: label, created: true };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the image."));
    reader.readAsDataURL(blob);
  });
}

const nextFrames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 300))),
  );

/**
 * Rendering through a diagram kind (ADR-0017): the kind's own reader builds the text, as a paste
 * on that kind does, and the edit is applied as one undo step. A new diagram starts empty — not
 * from the kind's blank template — so the text alone decides its lanes and steps.
 */
async function renderIntoKind(input: {
  kindId: unknown;
  body: string;
  existing: Diagram | undefined;
  newName: string;
  review: ReviewMode;
  navigate: (path: string) => void;
  navigates: boolean;
}): Promise<BridgeRenderResult> {
  const kind = requireTextKind(input.kindId);
  const nothing = { elements: 0, connections: 0, flows: 0 };
  if (input.existing && input.existing.kind !== kind.id) {
    throw new BridgeRequestError(
      "invalid",
      `Diagram "${input.existing.name}" is not a ${kind.id} diagram; render into a new one.`,
    );
  }
  // Check before creating anything: nothing changes on errors.
  const checked = kind.capture.build(
    kindCommandContextFor(input.existing ?? scratchDiagram(kind.id), []),
    input.body,
  );
  if ("errors" in checked) {
    return {
      diagramId: input.existing?.id ?? "",
      diagramName: input.existing?.name ?? input.newName,
      added: nothing,
      problems: kindProblems(kind.id, checked.errors),
      warnings: [],
    };
  }
  if ("refused" in checked) {
    throw new BridgeRequestError("invalid", englishKindText(checked.refused));
  }

  const store = useDiagramStore.getState();
  const target =
    input.existing ??
    store.addDiagram(
      input.newName || i18n.t("agentBridge.defaultDiagramName"),
      "context",
      undefined,
      null,
      undefined,
      { kind: kind.id },
    );
  await show(target.id, input.navigate, input.navigates);
  const before = useDiagramStore.getState().diagrams[target.id];
  const idsBefore = idsOf(target.id);
  const built = buildKindText(input.body);
  if (!built || !applyKindTextBuild(built)) {
    throw new BridgeRequestError("failed", "The diagram's kind did not add the text.");
  }
  const after = useDiagramStore.getState().diagrams[target.id];
  const count = (diagram: Diagram | undefined, of: "components" | "connections" | "flows") =>
    Object.keys(diagram?.snapshot[of] ?? {}).length;
  void waitForCanvas(() => useDiagramStore.getState().activeDiagramId === target.id, 5000).then(
    async (canvas) => {
      if (!canvas) return;
      await nextFrames();
      canvas.fit();
    },
  );
  const proposal =
    input.review === "propose"
      ? proposeAdded(target, idsAddedSince(target.id, idsBefore))
      : undefined;
  return {
    diagramId: target.id,
    diagramName: target.name,
    added: {
      elements: count(after, "components") - count(before, "components"),
      connections: count(after, "connections") - count(before, "connections"),
      flows: count(after, "flows") - count(before, "flows"),
    },
    problems: [],
    warnings: [],
    ...(proposal ? { proposal } : {}),
  };
}

export interface HandlerOptions {
  /**
   * An embed's one diagram (ADR-0018): the only one listed, read, exported or drawn into, a render
   * adds to it whatever name it is given, and nothing navigates.
   */
  singleDiagramId?: string;
  /**
   * Whether `diagrams.screenshot` works. The capture hooks it needs are registered by the
   * workspace page, so a host without it answers `unsupported` at once instead of waiting.
   */
  screenshots?: boolean;
}

export function createBridgeHandlers(
  navigate: (path: string) => void,
  options: HandlerOptions = {},
): BridgeHandlers {
  const single = options.singleDiagramId;
  const navigates = single === undefined;
  /** A diagram by id, within what this host may see. */
  const diagramById = (id: unknown): Diagram => {
    const diagram = requireDiagram(id);
    if (single !== undefined && diagram.id !== single) {
      throw new BridgeRequestError("not_found", `No diagram "${String(id)}".`);
    }
    return diagram;
  };
  return {
    "languages.list": async () =>
      listLanguages().map((language) => ({
        id: language.id,
        label: english(language.label),
        extensions: language.extensions,
        builtIn: language.builtIn,
        canParse: language.canParse,
        canSerialize: language.canSerialize,
      })),

    "languages.guide": async ({ language }) => {
      const id = requireLanguage(language).id;
      return { guide: (await readGuide(id)) ?? "" };
    },

    "languages.validate": async ({ language, text, kind }) => {
      const id = requireLanguage(language).id;
      const body = requireText(text, "text");
      if (kind !== undefined) {
        // The kind reads the text itself: its build, against an empty diagram, is the check.
        const target = requireTextKind(kind);
        const scratch = scratchDiagram(target.id);
        const built = target.capture.build(kindCommandContextFor(scratch, []), body);
        if ("errors" in built) return { problems: kindProblems(target.id, built.errors) };
        if ("refused" in built) {
          return {
            problems: [
              {
                code: kindProblemCode(target.id, built.refused),
                severity: "error",
                message: englishKindText(built.refused),
              },
            ],
          };
        }
        return { problems: [] };
      }
      const problems = await validateText(id, body);
      return { problems: problems.map(toBridgeProblem) };
    },

    "diagrams.list": async () => {
      const { diagrams, folders, activeDiagramId } = useDiagramStore.getState();
      return Object.values(diagrams)
        .filter((diagram) => single === undefined || diagram.id === single)
        .map((diagram) => ({
          id: diagram.id,
          name: diagram.name,
          folder: diagram.folderId ? (folders[diagram.folderId]?.name ?? null) : null,
          elements: Object.keys(diagram.snapshot.components).length,
          connections: Object.keys(diagram.snapshot.connections).length,
          flows: Object.keys(diagram.snapshot.flows ?? {}).length,
          open: diagram.id === activeDiagramId,
        }));
    },

    "diagrams.get": async ({ id, as }) => {
      const diagram = diagramById(id);
      const snapshot = toDiagramSnapshot(diagram);
      const result: BridgeDiagram = {
        id: diagram.id,
        name: diagram.name,
        elements: snapshot.components.map((c) => ({
          id: c.id,
          type: c.type,
          name: c.label,
          parentId: c.parentId,
          technology: c.technology,
          service: c.cloudServiceId,
        })),
        connections: snapshot.connections.map((c) => ({
          id: c.id,
          sourceId: c.sourceId,
          targetId: c.targetId,
          label: c.label,
          technology: c.technology,
        })),
        flows: (snapshot.flows ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          steps: f.steps.length,
        })),
      };
      if (as !== undefined) {
        const language = requireLanguage(as);
        if (!language.serialize) {
          throw new BridgeRequestError("unsupported", `${language.id} cannot write diagrams.`);
        }
        const written = await language.serialize(snapshot);
        result.text =
          typeof written === "string"
            ? written
            : written.map((file) => `# ${file.path}\n${file.content}`).join("\n\n");
      }
      return result;
    },

    "diagrams.render": async ({ language, text, diagramId, newDiagramName, kind, review }) => {
      const id = requireLanguage(language).id;
      const body = requireText(text, "text");
      const existing =
        diagramId !== undefined
          ? diagramById(diagramId)
          : single !== undefined
            ? requireDiagram(single)
            : undefined;
      const newName =
        single === undefined && typeof newDiagramName === "string" ? newDiagramName.trim() : "";
      const existingKind = existing && !newName ? kindTextCaptureFor(existing) : null;
      if (kind !== undefined || (existingKind && existing?.kind)) {
        return renderIntoKind({
          kindId: kind ?? existing?.kind,
          body,
          existing: newName ? undefined : existing,
          newName,
          review: reviewModeFor(review),
          navigate,
          navigates,
        });
      }
      const problems = (await validateText(id, body)).map(toBridgeProblem);
      const nothing = { elements: 0, connections: 0, flows: 0 };

      // Nothing changes on errors — not even the diagram that would have been created.
      if (problems.some((p) => p.severity === "error")) {
        return {
          diagramId: existing?.id ?? "",
          diagramName: existing?.name ?? newName,
          added: nothing,
          problems,
          warnings: [],
        };
      }

      const store = useDiagramStore.getState();
      const open = store.activeDiagramId ? store.diagrams[store.activeDiagramId] : undefined;
      const target =
        (newName ? store.addDiagram(newName, "container") : undefined) ??
        existing ??
        open ??
        store.addDiagram(i18n.t("agentBridge.defaultDiagramName"), "container");

      await show(target.id, navigate, navigates);
      const outcome = await importLanguageText(id, body, { x: 0, y: 0 });
      if (!outcome.ok) {
        if (outcome.reason === "invalid") {
          return {
            diagramId: target.id,
            diagramName: target.name,
            added: nothing,
            problems: outcome.problems.map(toBridgeProblem),
            warnings: [],
          };
        }
        throw new BridgeRequestError("failed", `The import did not complete (${outcome.reason}).`);
      }
      // Show the whole result, as a person would after a paste they asked for.
      void waitForCanvas(() => useDiagramStore.getState().activeDiagramId === target.id, 5000).then(
        async (canvas) => {
          if (!canvas) return;
          await nextFrames();
          canvas.fit();
        },
      );
      const proposal =
        reviewModeFor(review) === "propose"
          ? proposeAdded(target, {
              components: outcome.importedComponentIds,
              connections: outcome.importedConnectionIds,
              flows: outcome.importedFlowIds,
            })
          : undefined;
      const result: BridgeRenderResult = {
        diagramId: target.id,
        diagramName: target.name,
        added: {
          elements: outcome.importedComponentIds.length,
          connections: outcome.importedConnectionIds.length,
          flows: outcome.importedFlowIds.length,
        },
        problems,
        warnings: outcome.warnings,
        ...(proposal ? { proposal } : {}),
      };
      return result;
    },

    "diagrams.export": async ({ id, language }) => {
      const diagram = diagramById(id);
      const contribution = requireLanguage(language);
      if (!contribution.serialize) {
        throw new BridgeRequestError("unsupported", `${contribution.id} cannot write diagrams.`);
      }
      const written = await contribution.serialize(toDiagramSnapshot(diagram));
      return {
        text:
          typeof written === "string"
            ? written
            : written.map((file) => `# ${file.path}\n${file.content}`).join("\n\n"),
      };
    },

    "diagrams.screenshot": async ({ id }) => {
      if (options.screenshots === false) {
        throw new BridgeRequestError("unsupported", "This host cannot take screenshots.");
      }
      const diagram = diagramById(id);
      // A background tab does not paint: animation frames and node measuring wait until it is
      // shown, so a capture would hang until the agent gives up. Say why instead.
      if (document.visibilityState === "hidden") {
        throw new BridgeRequestError(
          "failed",
          "The Structura tab is in the background, so it cannot draw a screenshot. Ask the user to bring the tab to the front, then try again. Rendering works in the background.",
        );
      }
      await show(diagram.id, navigate, navigates);
      const canvas = await waitForCanvas(
        () => useDiagramStore.getState().activeDiagramId === diagram.id,
        5000,
      );
      if (!canvas) {
        throw new BridgeRequestError("failed", "The diagram's canvas did not open in the tab.");
      }
      // What a render added is left selected, as a paste leaves it; the agent looks at the
      // diagram, not at selection handles and outlines.
      useCanvasSelectionStore.getState().clearSelection();
      await nextFrames();
      return { png: await blobToBase64(await canvas.capture()) };
    },

    "icons.add": async ({ name, svg }) => addAgentIcon(name, svg),
  };
}
