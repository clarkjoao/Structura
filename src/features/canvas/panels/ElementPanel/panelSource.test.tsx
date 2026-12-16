import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { createTestDiagramStore } from "@/features/diagram/store/test-utils";
import type { Diagram } from "@/features/diagram";
import { PanelSourceProvider } from "./PanelSourceProvider";
import {
  usePanelActions,
  usePanelComponent,
  usePanelComponents,
  usePanelDiagram,
  usePanelDiagramLookup,
  useReadOnlyPanel,
} from "./panelSource";

function sharedDiagram(): Diagram {
  const store = createTestDiagramStore();
  const created = store.getState().addDiagram("Shared", "context");
  store.getState().openDiagram(created.id);
  store.getState().addComponent("system", "Only here", null, { x: 0, y: 0 });
  return store.getState().diagrams[created.id];
}

describe("panel source", () => {
  it("reads the diagram it was handed, read-only", () => {
    const diagram = sharedDiagram();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PanelSourceProvider diagram={diagram}>{children}</PanelSourceProvider>
    );
    const { result } = renderHook(
      () => ({
        readOnly: useReadOnlyPanel(),
        diagram: usePanelDiagram(),
        components: usePanelComponents(),
        lookup: usePanelDiagramLookup(),
      }),
      { wrapper },
    );
    expect(result.current.readOnly).toBe(true);
    expect(result.current.diagram?.id).toBe(diagram.id);
    expect(Object.values(result.current.components).map((c) => c.name)).toEqual(["Only here"]);
    expect(result.current.lookup(diagram.id)?.id).toBe(diagram.id);
    expect(result.current.lookup("elsewhere")).toBeUndefined();
  });

  it("finds a component of the handed diagram", () => {
    const diagram = sharedDiagram();
    const id = Object.keys(diagram.snapshot.components)[0];
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PanelSourceProvider diagram={diagram}>{children}</PanelSourceProvider>
    );
    const { result } = renderHook(() => usePanelComponent(id), { wrapper });
    expect(result.current?.name).toBe("Only here");
  });

  it("hands out inert actions when read-only", () => {
    const diagram = sharedDiagram();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PanelSourceProvider diagram={diagram}>{children}</PanelSourceProvider>
    );
    const { result } = renderHook(() => usePanelActions(), { wrapper });
    expect(Object.isFrozen(result.current)).toBe(true);
    expect(result.current.updateComponent("x", { name: "no" })).toBeUndefined();
    expect(result.current.removeComponent("x")).toBeUndefined();
  });

  it("is not read-only without a provider", () => {
    const { result } = renderHook(() => useReadOnlyPanel());
    expect(result.current).toBe(false);
  });
});

describe("panels read through the source", () => {
  const panelsRoot = join(__dirname, "..");
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
    });
  }

  it("no panel reads the workspace through a store hook except panelSource and the editor's bindings", () => {
    const offenders = sourceFiles(panelsRoot).filter((file) => {
      // panelSource reads through the bindings; EditorPanelStore is the editor's side of them.
      if (file.endsWith("panelSource.ts") || file.endsWith("EditorPanelStore.tsx")) return false;
      const text = readFileSync(file, "utf8");
      return /\buse(DiagramStore|DiagramActions|ActiveDiagram\w*|Components?|Connections?|Resolved\w+|Visible\w+|Flows|AllServices|AllComponents|Services)\b/.test(
        text,
      );
    });
    expect(offenders).toEqual([]);
  });
});
