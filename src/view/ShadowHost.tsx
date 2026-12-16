import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PortalContainerProvider } from "@/components/ui/portalContainer";
import type { CanvasTheme } from "@/lib/theme/canvasTheme";
import viewCss from "./view.css?inline";

/**
 * Draws its children inside a Shadow DOM that carries the viewer's own CSS, so the host page's
 * styles do not reach the viewer and Tailwind's preflight does not reach the host (ADR-0020).
 * Overlays (menus, popovers, dialogs) render inside it too, through the portal container.
 */
export function ShadowHost({
  theme,
  fontFamily,
  children,
}: {
  theme: CanvasTheme;
  fontFamily?: string | undefined;
  children: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [surface, setSurface] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = viewCss;
    const mountPoint = document.createElement("div");
    mountPoint.className = "structura-view h-full w-full bg-background text-foreground";
    mountPoint.style.height = "100%";
    mountPoint.style.width = "100%";
    root.append(style, mountPoint);
    setSurface(mountPoint);
    return () => {
      setSurface(null);
      style.remove();
      mountPoint.remove();
    };
  }, []);

  useLayoutEffect(() => {
    surface?.classList.toggle("dark", theme === "dark");
  }, [surface, theme]);

  // The CSS ships no web font (the host page chooses; a font its page loads is usable in here).
  useLayoutEffect(() => {
    if (!surface) return;
    if (fontFamily) {
      surface.style.fontFamily = fontFamily;
      surface.style.setProperty("--font-sans", fontFamily);
    } else {
      surface.style.removeProperty("font-family");
      surface.style.removeProperty("--font-sans");
    }
  }, [surface, fontFamily]);

  return (
    <div ref={hostRef} style={{ display: "block", height: "100%", width: "100%" }}>
      {surface &&
        createPortal(
          <PortalContainerProvider value={surface}>{children}</PortalContainerProvider>,
          surface,
        )}
    </div>
  );
}
