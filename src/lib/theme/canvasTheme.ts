import { createContext, useContext } from "react";

/**
 * The theme the canvas draws in. The app's theme lives in `hooks/useTheme` (persisted, applied
 * to the page); a viewer embedded in another site must not read or write that, so the canvas
 * asks this context instead. The editor provides the app's theme above its routes
 * (`EditorCanvasProviders`), a viewer provides the one its host passed, and with neither it is
 * light.
 */
export type CanvasTheme = "light" | "dark";

export const CanvasThemeContext = createContext<CanvasTheme>("light");

export const useCanvasTheme = (): CanvasTheme => useContext(CanvasThemeContext);
