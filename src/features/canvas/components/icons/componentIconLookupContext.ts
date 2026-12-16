import { createContext, useContext } from "react";
import { type IconDefinition } from "@/features/diagram/model";

export type ComponentIconLookup = (componentId: string) => IconDefinition | null;

export const ComponentIconLookupContext = createContext<ComponentIconLookup | null>(null);

/** A hook: the workspace's custom icon for a component. The editor provides it, the viewer has none. */
export type UseWorkspaceComponentIcon = (componentId: string) => IconDefinition | null;

export const WorkspaceComponentIconContext = createContext<UseWorkspaceComponentIcon>(() => null);

/**
 * Custom icon for a node: payload lookup when the viewer provided one,
 * otherwise the workspace's, which only the editor provides (ADR-0020).
 *
 * @example
 * const icon = useResolvedComponentIcon(elementId);
 */
export function useResolvedComponentIcon(componentId: string): IconDefinition | null {
  const lookup = useContext(ComponentIconLookupContext);
  const useWorkspaceIcon = useContext(WorkspaceComponentIconContext);
  const storeIcon = useWorkspaceIcon(componentId);
  if (lookup) return lookup(componentId);
  return storeIcon;
}
