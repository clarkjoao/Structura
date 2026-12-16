import { render, type RenderOptions } from "@testing-library/react";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { EditorPanelExtensions } from "../EditorPanelExtensions";

/**
 * Renders an element panel the way the editor mounts it: with the workspace store, the live-session
 * hooks and the preferences behind it. The panels read none of that without a host (ADR-0020), so a
 * test about the editor's panel says so here.
 */
export function renderInEditor(ui: ReactElement, options: Omit<RenderOptions, "queries"> = {}) {
  const Outer: ComponentType<{ children: ReactNode }> | undefined = options.wrapper;
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <EditorPanelExtensions>{Outer ? <Outer>{children}</Outer> : children}</EditorPanelExtensions>
  );
  return render(ui, { ...options, wrapper: Wrapper });
}
