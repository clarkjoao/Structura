import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useCollabStore } from "@/features/collaboration";
import { EditorPresence } from "./EditorPresence";
import { useIsGuest, usePresenceHighlight } from "./PresenceHighlightContext";

function Probe() {
  const highlight = usePresenceHighlight("el");
  return (
    <p data-testid="probe">
      {String(useIsGuest())}|{highlight?.userName ?? "nobody"}
    </p>
  );
}

afterEach(() => useCollabStore.setState(useCollabStore.getInitialState()));

describe("presence reaches the canvas only through the editor's provider", () => {
  it("shows nobody and no guest when nothing provides it (the viewer)", () => {
    render(<Probe />);
    expect(screen.getByTestId("probe").textContent).toBe("false|nobody");
  });

  it("reads the live session under the editor's provider", () => {
    useCollabStore.setState({
      session: {
        isHost: false,
        peers: [{ clientId: "p", user: { name: "Ana", color: "#f00" }, activeElementId: "el" }],
      },
      locks: {},
    } as never);
    render(
      <EditorPresence>
        <Probe />
      </EditorPresence>,
    );
    expect(screen.getByTestId("probe").textContent).toBe("true|Ana");
  });
});
