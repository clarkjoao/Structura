/**
 * `@structura/view`: the read-only canvas as a library (ADR-0020). Data in, callbacks out.
 *
 *   <StructuraView diagram={json} theme="dark" onElementClick={…} />
 *
 * For a page without React, `mount` (`@structura/view/mount`) brings its own.
 */
export { StructuraView, type StructuraViewProps } from "./StructuraView";
export type { Diagram } from "@/features/diagram";
export type { ViewerElementRef as StructuraElementRef } from "@/features/viewer/components/ViewerCanvas";
export type { CanvasNavigate as StructuraNavigate } from "@/features/canvas/contexts/CanvasNavigationContext";
export type { CanvasTheme as StructuraTheme } from "@/lib/theme/canvasTheme";
export {
  validateDiagram,
  isDiagram,
  type DiagramValidation,
  type StructuraViewError,
} from "./diagramCheck";
