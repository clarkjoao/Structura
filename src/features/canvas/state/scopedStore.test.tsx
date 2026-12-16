import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FocusTrail, useFocusTrailStore } from "../focus/focusTrail.store";
import { SharedReveal, useSharedRevealStore } from "../shared/useSharedRevealStore";
import { ReferencesTab, useReferencesTabStore } from "../selection-actions/referencesTab.store";

function RevealProbe({ id }: { id: string }) {
  const revealed = SharedReveal.useSelector((s) => s.originals.has("a"));
  const api = SharedReveal.useApi();
  return (
    <button data-testid={id} onClick={() => api.getState().toggleOriginal("a")}>
      {revealed ? "on" : "off"}
    </button>
  );
}

describe("a viewer's stores are its own", () => {
  it("two viewers do not share what one revealed", () => {
    render(
      <>
        <SharedReveal.Provider>
          <RevealProbe id="one" />
        </SharedReveal.Provider>
        <SharedReveal.Provider>
          <RevealProbe id="two" />
        </SharedReveal.Provider>
      </>,
    );
    act(() => screen.getByTestId("one").click());
    expect(screen.getByTestId("one").textContent).toBe("on");
    expect(screen.getByTestId("two").textContent).toBe("off");
    expect(useSharedRevealStore.getState().originals.size).toBe(0);
  });

  it("two viewers do not share the focus trail or the references request", () => {
    const seen: Array<ReturnType<typeof FocusTrail.useApi>> = [];
    const refs: Array<ReturnType<typeof ReferencesTab.useApi>> = [];
    function Grab() {
      seen.push(FocusTrail.useApi());
      refs.push(ReferencesTab.useApi());
      return null;
    }
    render(
      <>
        <FocusTrail.Provider>
          <ReferencesTab.Provider>
            <Grab />
          </ReferencesTab.Provider>
        </FocusTrail.Provider>
        <FocusTrail.Provider>
          <ReferencesTab.Provider>
            <Grab />
          </ReferencesTab.Provider>
        </FocusTrail.Provider>
      </>,
    );
    const [one, two] = seen;
    const [refsOne, refsTwo] = refs;
    one!
      .getState()
      .push({ nodeIds: ["x"], edgeIds: [], viewport: { x: 0, y: 0, zoom: 1 }, label: "x" });
    refsOne!.setState({ requestedFor: "x" });
    expect(one!.getState().entries).toHaveLength(1);
    expect(two!.getState().entries).toHaveLength(0);
    expect(refsTwo!.getState().requestedFor).toBeNull();
    expect(useFocusTrailStore.getState().entries).toHaveLength(0);
    expect(useReferencesTabStore.getState().requestedFor).toBeNull();
  });

  it("outside a provider the editor's singleton is in scope", () => {
    const seen: unknown[] = [];
    function Grab() {
      seen.push(FocusTrail.useApi());
      return null;
    }
    render(<Grab />);
    expect(seen[0]).toBe(useFocusTrailStore);
  });
});
