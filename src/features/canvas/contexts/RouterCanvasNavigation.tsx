import { useMemo, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { CanvasNavigationProvider, type CanvasNavigate } from "./CanvasNavigationContext";

/** The app's navigation: the services page and the editor, over the router above it. */
export function RouterCanvasNavigation({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const value = useMemo<CanvasNavigate>(
    () => (target) =>
      navigate(
        target.kind === "service"
          ? `/services?serviceId=${encodeURIComponent(target.id)}`
          : `/model/${target.id}`,
      ),
    [navigate],
  );
  return <CanvasNavigationProvider value={value}>{children}</CanvasNavigationProvider>;
}
