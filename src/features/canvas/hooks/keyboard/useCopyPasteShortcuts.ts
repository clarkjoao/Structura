import { focusDuplicatedNodes } from "../../focus/focusDuplicatedNodes";
import { useCallback, type MutableRefObject } from "react";
import { toast } from "sonner";
import type { ReactFlowInstance } from "@xyflow/react";
import {
  useDiagramStore,
  type Component,
  type Connection,
  type ClipboardEntry,
  type Diagram,
  type DiagramModel,
  type NodeLayout,
} from "@/features/diagram";
import {
  isModKeyPressed,
  keyMatchesLetter,
  getSelectedNodes,
  getCopyableIds,
  getPasteFlowPosition,
  getOffsetPositionOfNodes,
  KEY,
  type KeyHandler,
} from "./helpers";
import { duplicateSelection } from "../../utils/duplicateSelection";
import {
  readDrawioFromClipboard,
  readTextFromClipboard,
  readRasterImageBlobFromClipboard,
  readStructuraClipboard,
  readSvgFromClipboard,
  writeDrawioToClipboard,
} from "@/lib/clipboard";
import { parseDrawioXml } from "@/lib/export-service/import-drawio";
import {
  looksLikeStructurizrDsl,
  parseStructurizrDsl,
} from "@/lib/export-service/import-structurizr";
import { rasterBlobToSvgMarkup } from "@/features/canvas/utils/wrapRasterAsSvg";

interface UseCopyPasteShortcutsParams {
  diagram: Diagram | DiagramModel | null | undefined;
  selectedNodeId: string | null;
  reactFlowInstance: ReactFlowInstance;
  reactFlowWrapperRef: React.RefObject<HTMLDivElement | null>;
  copyToClipboard: (ids: string[]) => void;
  pasteFromClipboard: (
    position?: { x: number; y: number },
    options?: { preserveParentWhenMissing?: boolean },
  ) => string[];
  importDrawioResult: (
    components: Component[],
    connections: Connection[],
    layouts: NodeLayout[],
  ) => string[];
  hydrateClipboard: (entry: ClipboardEntry) => void;
  pasteSvgAsCanvasNode: (svgContent: string, position: { x: number; y: number }) => string | null;
  services: Record<string, { id: string; name: string }>;
  exportDrawioXml: (componentIds: string[]) => string;
  setSelectedNodeIds: (ids: Set<string>) => void;
  lastPointerScreenRef: MutableRefObject<{ x: number; y: number } | null>;
  mediaPasteConsumedRef: MutableRefObject<boolean>;
  translate: (key: string) => string;
}

export function useCopyPasteShortcuts({
  diagram,
  selectedNodeId,
  reactFlowInstance,
  reactFlowWrapperRef,
  copyToClipboard,
  pasteFromClipboard,
  importDrawioResult,
  hydrateClipboard,
  pasteSvgAsCanvasNode,
  services,
  exportDrawioXml,
  setSelectedNodeIds,
  lastPointerScreenRef,
  mediaPasteConsumedRef,
  translate,
}: UseCopyPasteShortcutsParams): KeyHandler {
  return useCallback(
    async (event: KeyboardEvent): Promise<boolean> => {
      if (!diagram) return false;
      const mod = isModKeyPressed(event);
      if (!mod) return false;

      if (keyMatchesLetter(event, KEY.C)) {
        event.preventDefault();
        const nodes = getSelectedNodes(reactFlowInstance, selectedNodeId);
        const ids = getCopyableIds(diagram, nodes);
        if (ids.length > 0) {
          copyToClipboard(ids);
          try {
            const xml = exportDrawioXml(ids);
            const entry = useDiagramStore.getState().clipboard;
            void writeDrawioToClipboard(xml, entry ?? undefined);
          } catch {
            // drawio export is best-effort; internal clipboard copy already succeeded
          }
        }
        return true;
      }

      if (keyMatchesLetter(event, KEY.V)) {
        event.preventDefault();

        // Let the capture-phase `paste` listener claim Finder files / text SVG first.
        await Promise.resolve();
        if (mediaPasteConsumedRef.current) {
          mediaPasteConsumedRef.current = false;
          return true;
        }

        const pastePos = getPasteFlowPosition(
          reactFlowInstance,
          reactFlowWrapperRef,
          lastPointerScreenRef.current,
        );

        // Fallback: Clipboard API (screenshots / image/svg+xml) when paste
        // event had no files or plain-text SVG.
        const svgMarkup = await readSvgFromClipboard();
        if (svgMarkup) {
          const newId = pasteSvgAsCanvasNode(svgMarkup, pastePos);
          if (newId) {
            reactFlowInstance.setNodes((nodes) =>
              nodes.map((n) => ({ ...n, selected: n.id === newId })),
            );
            setSelectedNodeIds(new Set([newId]));
          }
          return true;
        }

        const rasterBlob = await readRasterImageBlobFromClipboard();
        if (rasterBlob) {
          const wrapped = await rasterBlobToSvgMarkup(rasterBlob, rasterBlob.type);
          if (!wrapped) {
            toast.error(translate("icons.svgTooLarge"));
            return true;
          }
          const newId = pasteSvgAsCanvasNode(wrapped, pastePos);
          if (newId) {
            reactFlowInstance.setNodes((nodes) =>
              nodes.map((n) => ({ ...n, selected: n.id === newId })),
            );
            setSelectedNodeIds(new Set([newId]));
          }
          return true;
        }

        const structuraEntry = await readStructuraClipboard();
        if (structuraEntry) {
          hydrateClipboard(structuraEntry);
        } else {
          const drawioXml = await readDrawioFromClipboard();
          if (drawioXml) {
            const pasteCenter = getPasteFlowPosition(
              reactFlowInstance,
              reactFlowWrapperRef,
              lastPointerScreenRef.current,
            );
            const result = parseDrawioXml(drawioXml, pasteCenter, services);
            if (result.components.length > 0 || result.connections.length > 0) {
              const newIds = importDrawioResult(
                result.components,
                result.connections,
                result.layouts,
              );
              if (newIds.length > 0) {
                reactFlowInstance.setNodes((nodes) =>
                  nodes.map((node) => ({ ...node, selected: newIds.includes(node.id) })),
                );
                setSelectedNodeIds(new Set(newIds));
              }
              return true;
            }
          } else {
            const text = await readTextFromClipboard();
            if (text && looksLikeStructurizrDsl(text)) {
              const result = parseStructurizrDsl(text, pastePos);
              if (result.components.length > 0) {
                const newIds = importDrawioResult(
                  result.components,
                  result.connections,
                  result.layouts,
                );
                reactFlowInstance.setNodes((nodes) =>
                  nodes.map((node) => ({ ...node, selected: newIds.includes(node.id) })),
                );
                setSelectedNodeIds(new Set(newIds));
                return true;
              }
            }
          }
        }

        const clipboardIds =
          useDiagramStore.getState().clipboard?.components.map((component) => component.id) ?? [];

        const offsetPos =
          diagram && clipboardIds.length > 0
            ? getOffsetPositionOfNodes(diagram, clipboardIds)
            : null;

        const elementPastePos = offsetPos ?? pastePos;
        const newIds = pasteFromClipboard(elementPastePos);
        focusDuplicatedNodes(reactFlowInstance, newIds);
        return true;
      }

      if (keyMatchesLetter(event, KEY.D)) {
        event.preventDefault();
        const selectedNodes = getSelectedNodes(reactFlowInstance, selectedNodeId);
        const newIds = duplicateSelection({
          diagram,
          nodes: selectedNodes,
          copyToClipboard,
          pasteFromClipboard,
        });
        focusDuplicatedNodes(reactFlowInstance, newIds);
        return true;
      }

      return false;
    },
    [
      diagram,
      selectedNodeId,
      reactFlowInstance,
      reactFlowWrapperRef,
      copyToClipboard,
      pasteFromClipboard,
      importDrawioResult,
      hydrateClipboard,
      pasteSvgAsCanvasNode,
      services,
      exportDrawioXml,
      setSelectedNodeIds,
      lastPointerScreenRef,
      mediaPasteConsumedRef,
      translate,
    ],
  );
}
