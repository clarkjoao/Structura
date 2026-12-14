import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import i18n from "@/infrastructure/i18n";

vi.mock("@/features/diagram", () => ({
  useDiagramStore: {
    getState: () => ({
      pushHistoryBoundary: () => undefined,
      updateNodeLayout: () => undefined,
      activeDiagramId: null,
      diagrams: {},
    }),
  },
}));

import { setChatAgentHost } from "../agent/host";
import { useLLMStore } from "../store";
import type { LLMConfig } from "../types";
import { LimitedPathNotice } from "./LimitedPathNotice";
import { ToolHintNotice } from "./ToolHintNotice";

const host = { transport: {} as never, activeDiagram: () => null };
const custom: LLMConfig = {
  mode: "direct",
  provider: "custom",
  preset: "ollama",
  apiKey: "",
  model: "llama3.2",
  baseUrl: "http://localhost:11434/v1",
};

const show = (config: LLMConfig, onOpenSettings = vi.fn()) => {
  useLLMStore.setState({ config });
  render(<LimitedPathNotice onOpenSettings={onOpenSettings} />);
  return onOpenSettings;
};

beforeEach(async () => {
  await i18n.changeLanguage("en");
  setChatAgentHost(host);
});
afterEach(() => setChatAgentHost(null));

describe("the composer notice for the limited path (ADR-0019)", () => {
  it("proxy: says simple edits only, why, and links to settings", () => {
    const open = show({ ...custom, mode: "proxy" });
    expect(screen.getByText("Simple edits only")).toBeTruthy();
    expect(screen.getByText(/team proxy does not carry tool calls/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Connection settings" }));
    expect(open).toHaveBeenCalled();
  });

  it("unknown: says the model is not known to take tools, and to test", () => {
    show(custom);
    expect(screen.getByRole("note").getAttribute("data-reason")).toBe("unknown");
    expect(screen.getByText(/not known to take tool calls/)).toBeTruthy();
  });

  it("false: says tool use was set off", () => {
    show({ ...custom, toolUse: false });
    expect(screen.getByRole("note").getAttribute("data-reason")).toBe("false");
    expect(screen.getByText(/set as not taking tool calls/)).toBeTruthy();
  });

  it("is in Portuguese when the app is", async () => {
    await i18n.changeLanguage("pt-BR");
    show({ ...custom, mode: "proxy" });
    expect(screen.getByText("Apenas edições simples")).toBeTruthy();
  });

  it("shows nothing for an agent, nor in an app with no host API", () => {
    const { unmount } = render(<LimitedPathNotice onOpenSettings={() => undefined} />);
    unmount();
    show({ ...custom, toolUse: true });
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("shows nothing in an app with no host API", () => {
    setChatAgentHost(null);
    show({ ...custom, mode: "proxy" });
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("the notice when no tool call came back (ADR-0019)", () => {
  beforeEach(() => {
    useLLMStore.setState({
      connections: [
        { id: "c1", name: "OR", mode: "direct", provider: "custom", apiKey: "", model: "m" },
      ],
      activeConnectionId: "c1",
      toolHint: { connectionId: "c1", model: "m" },
    });
  });

  it("offers to mark the model as not supporting tools, which turns tool use off", () => {
    render(<ToolHintNotice onOpenSettings={() => undefined} />);
    expect(screen.getByText("No tool call came back")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark as not supporting tools" }));
    expect(useLLMStore.getState().connections[0]!.toolUse).toBe(false);
    expect(useLLMStore.getState().toolHint).toBeNull();
  });

  it("can be dismissed, and shows nothing without a hint", () => {
    const { rerender } = render(<ToolHintNotice onOpenSettings={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    rerender(<ToolHintNotice onOpenSettings={() => undefined} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
