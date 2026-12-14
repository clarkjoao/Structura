import i18n from "@/infrastructure/i18n/i18n";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import type { Diagram } from "@/features/diagram";
import { toDiagramSnapshot } from "@/features/plugins/snapshots";
import { getLanguage } from "@/features/languages/registry";
import { listLanguages, readGuide, validateText } from "@/features/languages/service";
import { resolveLanguageText } from "@/features/languages/text";
import type { LanguageProblem, LanguageText } from "@/features/languages/language.types";
import { importLanguageText } from "@/features/canvas/chrome/languageTextPaste";
import { BridgeRequestError, type BridgeHandlers } from "./client";
import { waitForCanvas } from "./capture";
import type { BridgeDiagram, BridgeProblem, BridgeRenderResult } from "./protocol";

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
async function show(diagramId: string, navigate: (path: string) => void): Promise<void> {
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

export function createBridgeHandlers(navigate: (path: string) => void): BridgeHandlers {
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

    "languages.validate": async ({ language, text }) => {
      const id = requireLanguage(language).id;
      const problems = await validateText(id, requireText(text, "text"));
      return { problems: problems.map(toBridgeProblem) };
    },

    "diagrams.list": async () => {
      const { diagrams, folders, activeDiagramId } = useDiagramStore.getState();
      return Object.values(diagrams).map((diagram) => ({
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
      const diagram = requireDiagram(id);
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

    "diagrams.render": async ({ language, text, diagramId, newDiagramName }) => {
      const id = requireLanguage(language).id;
      const body = requireText(text, "text");
      const existing = diagramId !== undefined ? requireDiagram(diagramId) : undefined;
      const newName = typeof newDiagramName === "string" ? newDiagramName.trim() : "";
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

      await show(target.id, navigate);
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
      };
      return result;
    },

    "diagrams.export": async ({ id, language }) => {
      const diagram = requireDiagram(id);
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
      const diagram = requireDiagram(id);
      // A background tab does not paint: animation frames and node measuring wait until it is
      // shown, so a capture would hang until the agent gives up. Say why instead.
      if (document.visibilityState === "hidden") {
        throw new BridgeRequestError(
          "failed",
          "The Structura tab is in the background, so it cannot draw a screenshot. Ask the user to bring the tab to the front, then try again. Rendering works in the background.",
        );
      }
      await show(diagram.id, navigate);
      const canvas = await waitForCanvas(
        () => useDiagramStore.getState().activeDiagramId === diagram.id,
        5000,
      );
      if (!canvas) {
        throw new BridgeRequestError("failed", "The diagram's canvas did not open in the tab.");
      }
      await nextFrames();
      return { png: await blobToBase64(await canvas.capture()) };
    },
  };
}
