import type { ReactNode } from "react";
import { CanvasThemeContext, type CanvasTheme } from "./canvasTheme";

export function CanvasThemeProvider({
  theme,
  children,
}: {
  theme: CanvasTheme;
  children: ReactNode;
}) {
  return <CanvasThemeContext.Provider value={theme}>{children}</CanvasThemeContext.Provider>;
}
