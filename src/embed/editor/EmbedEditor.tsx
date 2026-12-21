import { useEffect, useMemo, useState } from "react";
import Canvas from "@/features/canvas/Canvas";
import { DiagramFlowProvider, useDiagramFlow } from "@/features/canvas/core/DiagramFlowProvider";
import { FlowModeProvider } from "@/features/canvas/flow/FlowModeContext";
import { useDiagramStore } from "@/features/diagram/store/diagram.store";
import { createContributionTracker, createScopedPluginApi } from "@/features/plugins/plugin-api";
import { createHostApi } from "@/features/host-api/api";
import { createBridgeHandlers } from "@/features/agent-bridge/handlers";
import { setCanvasHooks } from "@/features/agent-bridge/capture";
import { exportPng } from "@/lib/export-service/export-png";
import { EMBED_ORIGIN_GRANTS } from "@/features/viewer/embedMessageGuard";
import { acceptsHostMessage } from "../host-message";
import { serveHostCall } from "./host-call";
import type { PluginManifest } from "@/features/plugins/plugin.types";
import { postToHost } from "../protocol";
import {
  EDITOR_APPLIED,
  EDITOR_APPLY,
  EDITOR_READY,
  EDITOR_SNAPSHOT,
  HOST_CALL,
  readHostMessage,
} from "./protocol";

/** The host acts as a plugin over the bridge: same facade, same sanitization. */
const HOST_MANIFEST: PluginManifest = {
  id: "structura-embed-host",
  name: "Embed host",
  version: "1.0.0",
  author: "Structura",
  description: "The page or extension driving the editable embed",
  apiVersion: "^1.10",
  capabilities: ["diagram:read", "diagram:write", "events:diagram"],
};

/** One fresh diagram per load: whatever the frame's storage kept from a previous one goes. */
function openFreshDiagram(): string {
  const store = useDiagramStore.getState();
  for (const id of Object.keys(store.diagrams)) store.deleteDiagram(id, { permanent: true });
  const created = useDiagramStore.getState().addDiagram("opscr", "container");
  useDiagramStore.getState().openDiagram(created.id);
  return created.id;
}

/**
 * The host API's view of this canvas (ADR-0016, as the workspace registers it): fit the diagram
 * into view after a render, and capture the whole diagram as a PNG, whatever the host's pan and
 * zoom. They go when the canvas does.
 */
function CanvasCaptureHooks(): null {
  const instance = useDiagramFlow();
  useEffect(() => {
    setCanvasHooks({
      fit: () => void instance.fitView({ padding: 0.15 }),
      capture: () => {
        const state = useDiagramStore.getState();
        const active = state.activeDiagramId ? state.diagrams[state.activeDiagramId] : undefined;
        if (!active) return Promise.reject(new Error("No diagram is open."));
        return exportPng(active, "full", instance);
      },
    });
    return () => setCanvasHooks(null);
  }, [instance]);
  return null;
}

/**
 * The editable embed: Structura's own canvas on one in-memory diagram, driven by its host over
 * `postMessage` (./protocol.ts).
 */
export function EmbedEditor() {
  const [diagramId] = useState(openFreshDiagram);
  const api = useMemo(() => createScopedPluginApi(HOST_MANIFEST, createContributionTracker()), []);
  // The host API (ADR-0018) over this one diagram: no routes. Screenshots work once the canvas has
  // registered its hooks (`CanvasCaptureHooks`).
  const hostApi = useMemo(
    () => createHostApi(createBridgeHandlers(() => undefined, { singleDiagramId: diagramId })),
    [diagramId],
  );

  useEffect(() => {
    const sendSnapshot = () => {
      const diagram = api.getDiagram(diagramId);
      if (diagram) postToHost({ type: EDITOR_SNAPSHOT, diagram });
    };
    const unsubscribe = api.onDiagramChange((changed) => {
      if (changed === diagramId) sendSnapshot();
    });
    const onMessage = (event: MessageEvent) => {
      const message = readHostMessage(event.data);
      if (!message) return;
      // A host call is gated by its own origin grants (`serveHostCall`); the rest must come from the embedding page.
      if (message.type !== HOST_CALL && !acceptsHostMessage(event)) return;
      if (message.type === EDITOR_APPLY) {
        const result = api.applyChanges(message.changes);
        postToHost({
          type: EDITOR_APPLIED,
          requestId: message.requestId,
          result,
          diagram: api.getDiagram(diagramId),
        });
      } else if (message.type === HOST_CALL) {
        void serveHostCall({
          event,
          context: { self: window, parent: window.parent },
          grants: EMBED_ORIGIN_GRANTS,
          hostApi,
          reply: (answer, origin) => window.parent.postMessage(answer, origin),
        });
      } else {
        document.documentElement.classList.toggle("dark", message.theme === "dark");
      }
    };
    window.addEventListener("message", onMessage);
    postToHost({ type: EDITOR_READY });
    sendSnapshot();
    return () => {
      unsubscribe();
      window.removeEventListener("message", onMessage);
    };
  }, [api, diagramId, hostApi]);

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative" }}>
      <FlowModeProvider>
        <DiagramFlowProvider>
          <CanvasCaptureHooks />
          {/* No chat: the hosts (VSCode) have their own assistant editing the files. */}
          <Canvas showChat={false} />
        </DiagramFlowProvider>
      </FlowModeProvider>
    </div>
  );
}
