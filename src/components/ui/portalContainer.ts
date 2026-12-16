import { createContext, useContext } from "react";

/**
 * Where overlays (menus, popovers, dialogs, selects) render. Undefined is the page's body, which is
 * right for the app. A viewer that lives inside a Shadow DOM points this inside it, so its
 * overlays are styled by its own CSS and do not escape into the host page (ADR-0020).
 */
const PortalContainerContext = createContext<HTMLElement | undefined>(undefined);

export const PortalContainerProvider = PortalContainerContext.Provider;

export const usePortalContainer = (): HTMLElement | undefined => useContext(PortalContainerContext);
