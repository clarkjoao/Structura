import { useEffect, useRef } from "react";
import "@/features/cloud/bootstrap";
import "@/features/elements/bootstrap";
import type { Diagram } from "@/features/diagram";
import {
  CanvasNavigationProvider,
  type CanvasNavigate,
} from "@/features/canvas/contexts/CanvasNavigationContext";
import { ViewerCanvas } from "@/features/viewer/components/ViewerCanvas";
import type { ViewerElementRef } from "@/features/viewer/components/ViewerCanvas";
import type { ReaderCatalog } from "@/features/diagram/utils/reader-catalog";
import type { CanvasTheme } from "@/lib/theme/canvasTheme";
import { ShadowHost } from "./ShadowHost";
import { diagramProblems, type StructuraViewError } from "./diagramCheck";
import { ViewerErrorBoundary, ViewerErrorMessage } from "./ViewerErrorBoundary";

export type { StructuraViewError } from "./diagramCheck";

/**
 * The public surface of `@structura/view` (ADR-0020): data in, callbacks out. It is the same
 * `ViewerCanvas` the app's `/viewer` and the embed mount; this only names what a host may pass.
 * Additions are minor, removals major.
 */
export interface StructuraViewProps {
  /** A Structura diagram, laid out (positions are drawn as given). */
  diagram: Diagram;
  /** The names the diagram shows but does not hold: its services' and linked diagrams'. */
  catalog?: ReaderCatalog;
  theme?: CanvasTheme;
  /** `en` or `pt-BR`; `pt…` and `en…` tags resolve. The page's language when absent. */
  locale?: string;
  /**
   * The viewer's font. It ships none: without this it uses the system's sans-serif, and a web font
   * the host page loads is usable here (`fontFamily="Inter, sans-serif"`).
   */
  fontFamily?: string;
  /** Open on this flow and stay on it. */
  flowId?: string | null;
  /** A search box on the canvas. */
  searchable?: boolean;
  /** Bring these elements into view. */
  focus?: { ids: readonly string[]; token: number } | null;
  /** The inspector and the flows list beside the canvas. */
  panels?: boolean;
  onElementClick?: (element: ViewerElementRef) => void;
  onElementDoubleClick?: (element: ViewerElementRef) => void;
  /** A link to another diagram or service was followed; nothing navigates unless the host does. */
  onNavigate?: CanvasNavigate;
  /**
   * The diagram is not one (`invalid-diagram`) or drawing it threw (`render`). The viewer shows a
   * message in its place and recovers when `diagram` changes.
   */
  onError?: (error: StructuraViewError) => void;
}

export function StructuraView({
  diagram,
  catalog,
  theme,
  locale,
  fontFamily,
  flowId,
  searchable,
  focus,
  panels,
  onElementClick,
  onElementDoubleClick,
  onNavigate,
  onError,
}: StructuraViewProps) {
  const problems = diagramProblems(diagram);
  const invalid: StructuraViewError | null =
    problems.length === 0
      ? null
      : { kind: "invalid-diagram", message: problems.slice(0, 3).join("; ") };
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (invalid === null) reported.current = null;
    else if (reported.current !== invalid.message) {
      reported.current = invalid.message;
      onError?.(invalid);
    }
  });
  return (
    <ShadowHost theme={theme ?? "light"} fontFamily={fontFamily}>
      {invalid ? (
        <ViewerErrorMessage error={invalid} locale={locale} />
      ) : (
        <ViewerErrorBoundary resetKey={diagram} locale={locale} onError={onError}>
          <CanvasNavigationProvider value={onNavigate ?? NO_NAVIGATION}>
            <ViewerCanvas
              diagram={diagram}
              {...(catalog && { catalog })}
              {...(theme && { theme })}
              {...(locale && { locale })}
              {...(onElementClick && { onElementClick })}
              {...(onElementDoubleClick && { onElementDoubleClick })}
              initialFlowId={flowId ?? null}
              lockedToInitialFlow={flowId != null}
              searchable={searchable ?? false}
              focus={focus ?? null}
              showOpenInStructuraButton={false}
              sidePanels={panels ?? false}
            />
          </CanvasNavigationProvider>
        </ViewerErrorBoundary>
      )}
    </ShadowHost>
  );
}

const NO_NAVIGATION: CanvasNavigate = () => {};
