import { createContext, useContext } from "react";

/** Where an element of the canvas asks to go: the service it stands for, or a linked diagram. */
export type CanvasNavigationTarget =
  | { readonly kind: "service"; readonly id: string }
  | { readonly kind: "diagram"; readonly id: string };

export type CanvasNavigate = (target: CanvasNavigationTarget) => void;

/**
 * How the canvas leaves itself. The default does nothing, so the read-only viewer needs no router
 * (ADR-0020): a host that can go somewhere provides a function that does. The app provides one
 * over its router (`RouterCanvasNavigation.tsx`), and an embedding page can provide its own.
 */
const CanvasNavigationContext = createContext<CanvasNavigate>(() => {});

export const CanvasNavigationProvider = CanvasNavigationContext.Provider;

export const useCanvasNavigate = (): CanvasNavigate => useContext(CanvasNavigationContext);
