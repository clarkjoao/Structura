import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ReactFlowProvider, type Node } from "@xyflow/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useDiagramStore } from "@/features/diagram";
import { useAutoLayout } from "./useAutoLayout";

/**
 * Arranging under the reading rules says what they did: the references made,
 * and how the connections that point back were handled.
 */

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

function wrapper({ children }: { children: ReactNode }) {
  return <ReactFlowProvider>{children}</ReactFlowProvider>;
}

const measured: Node[] = [
  { id: "m", position: { x: 0, y: 0 }, data: {}, measured: { width: 100, height: 50 } },
];

async function arrange() {
  const { result } = renderHook(() => useAutoLayout(), { wrapper });
  const state = useDiagramStore.getState();
  const diagram = state.diagrams[state.activeDiagramId!]!;
  await act(async () => {
    await result.current.runAutoLayout(
      diagram.snapshot.components,
      Object.values(diagram.snapshot.connections),
      diagram.nodeLayouts,
      measured,
    );
  });
}

describe("the arrangement's message under the reading rules", () => {
  afterEach(() => {
    vi.mocked(toast.success).mockClear();
  });

  it("names the references and summarises the connections that point back", async () => {
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram("Loop toast", "container");
    store.openDiagram(diagram.id);
    const ids = ["A", "B", "C", "D", "E"].map(
      (name) => useDiagramStore.getState().addComponent("system", name, null).id,
    );
    for (let i = 0; i < ids.length - 1; i += 1) {
      useDiagramStore.getState().addConnection(ids[i]!, ids[i + 1]!, "calls");
    }
    useDiagramStore.getState().addConnection(ids[4]!, ids[0]!, "retries");

    await arrange();

    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining("1 reference replaces a long line"),
      {
        action: expect.objectContaining({ label: "Undo" }),
        description: expect.stringMatching(
          /^1 connection points back: 0 stays .*, 1 moved onto a reference, 0 stays/,
        ),
      },
    );
  });

  it("says how many long forward lines moved onto references", async () => {
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram("Forward toast", "container");
    store.openDiagram(diagram.id);
    const ids = ["A", "B", "C", "D", "E", "F", "G", "H", "I"].map(
      (name) => useDiagramStore.getState().addComponent("system", name, null).id,
    );
    for (let i = 0; i < ids.length - 1; i += 1) {
      useDiagramStore.getState().addConnection(ids[i]!, ids[i + 1]!, "");
    }
    // Eight columns ahead, past the forward limit.
    useDiagramStore.getState().addConnection(ids[0]!, ids[8]!, "");

    await arrange();

    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining("1 reference replaces a long line"),
      {
        action: expect.objectContaining({ label: "Undo" }),
        description: "1 long forward line moved onto a reference.",
      },
    );
  });

  it("says nothing more when no connection points back", async () => {
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram("No loop toast", "container");
    store.openDiagram(diagram.id);
    const a = useDiagramStore.getState().addComponent("system", "A", null);
    const b = useDiagramStore.getState().addComponent("system", "B", null);
    useDiagramStore.getState().addConnection(a.id, b.id, "calls");

    await arrange();

    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("applied"), {
      action: expect.objectContaining({ label: "Undo" }),
      description: undefined,
    });
  });
});

describe("arranging over hand-drawn routes", () => {
  afterEach(() => {
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.warning).mockClear();
  });

  it("says which routes it would redraw, and applies only once that is confirmed", async () => {
    const store = useDiagramStore.getState();
    const diagram = store.addDiagram("Manual routes", "container");
    store.openDiagram(diagram.id);
    const a = useDiagramStore.getState().addComponent("system", "A", null, { x: 0, y: 900 });
    const b = useDiagramStore.getState().addComponent("system", "B", null, { x: 1200, y: 0 });
    const connection = useDiagramStore.getState().addConnection(a.id, b.id, "calls")!;
    useDiagramStore
      .getState()
      .setEdgeControlPoints(diagram.id, connection.id, [{ id: "p1", x: 600, y: 450 }]);
    const before = JSON.stringify(useDiagramStore.getState().diagrams[diagram.id]!.nodeLayouts);

    await arrange();

    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(JSON.stringify(useDiagramStore.getState().diagrams[diagram.id]!.nodeLayouts)).toBe(
      before,
    );

    const options = vi.mocked(toast.warning).mock.calls[0]![1] as unknown as {
      action: { onClick: () => void };
    };
    await act(async () => options.action.onClick());

    expect(toast.success).toHaveBeenCalled();
    expect(JSON.stringify(useDiagramStore.getState().diagrams[diagram.id]!.nodeLayouts)).not.toBe(
      before,
    );
  });
});
