import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import i18n from "@/infrastructure/i18n";

const testConnection = vi.hoisted(() => vi.fn());
vi.mock("../../connections/test-connection", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../connections/test-connection")>()),
  testConnection,
}));

import { TestConnectionPanel } from "./TestConnectionPanel";
import { emptyDraft } from "./draft";

const okResult = {
  reachable: true,
  authOk: false,
  models: 469,
  modelFound: true,
  tools: undefined,
  images: true,
  error: { kind: "auth", hint: "" },
};

describe("TestConnectionPanel", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    testConnection.mockReset();
    testConnection.mockResolvedValue(okResult);
  });

  it("forgets a result when the endpoint, key or model changes", async () => {
    const draft = { ...emptyDraft("openrouter"), model: "a/model" };
    const { rerender } = render(<TestConnectionPanel draft={draft} onRecord={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(screen.getByText("Server reachable")).toBeTruthy());

    rerender(
      <TestConnectionPanel draft={{ ...draft, model: "b/model" }} onRecord={() => undefined} />,
    );
    await waitFor(() => expect(screen.queryByText("Server reachable")).toBeNull());
  });

  it("keeps a result when only something it does not describe changes", async () => {
    const draft = { ...emptyDraft("openrouter"), model: "a/model" };
    const { rerender } = render(<TestConnectionPanel draft={draft} onRecord={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    await waitFor(() => expect(screen.getByText("Server reachable")).toBeTruthy());

    rerender(
      <TestConnectionPanel draft={{ ...draft, name: "Renamed" }} onRecord={() => undefined} />,
    );
    expect(screen.getByText("Server reachable")).toBeTruthy();
  });

  it("drops a test that finishes after the connection changed", async () => {
    let resolve: (value: typeof okResult) => void = () => undefined;
    testConnection.mockReturnValue(new Promise((r) => (resolve = r)));
    const draft = { ...emptyDraft("openrouter"), model: "a/model" };
    const onRecord = vi.fn();
    const { rerender } = render(<TestConnectionPanel draft={draft} onRecord={onRecord} />);
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    rerender(<TestConnectionPanel draft={{ ...draft, model: "b/model" }} onRecord={onRecord} />);
    resolve(okResult);
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByText("Server reachable")).toBeNull();
  });
});
