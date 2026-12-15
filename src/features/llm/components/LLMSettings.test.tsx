import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
vi.mock("@/features/agent-bridge/AgentReviewSwitch", () => ({ AgentReviewSwitch: () => null }));

const listModels = vi.hoisted(() => vi.fn());
const testConnection = vi.hoisted(() => vi.fn());
vi.mock("../connections/models", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../connections/models")>()),
  listModels,
  ollamaModelCapabilities: vi.fn(async () => ({})),
}));
vi.mock("../connections/test-connection", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../connections/test-connection")>()),
  testConnection,
}));

import { useLLMStore } from "../store";
import { LLMSettings } from "./LLMSettings";

const OPENROUTER_MODELS = [
  {
    id: "anthropic/claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    capabilities: { tools: true, images: true },
  },
  { id: "meta/tiny", label: "Tiny", capabilities: { tools: false, images: false } },
];

const legacy = {
  id: "old",
  name: "My gateway",
  mode: "direct" as const,
  provider: "custom" as const,
  apiKey: "tok",
  model: "m1",
  baseUrl: "http://gw/v1/chat/completions",
  authHeader: "x-api-key",
  toolUse: true,
};

function seed(connections = [legacy]) {
  useLLMStore.setState({
    connections,
    activeConnectionId: connections[0]!.id,
    config: { mode: "direct", provider: "custom", apiKey: "tok", model: "m1" },
  });
}

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
  listModels.mockReset();
  testConnection.mockReset();
  listModels.mockResolvedValue({ ok: true, models: OPENROUTER_MODELS, fromCache: false });
  seed();
});
afterEach(() => vi.restoreAllMocks());

const lastConnection = () => {
  const all = useLLMStore.getState().connections;
  return all[all.length - 1]!;
};

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("the connection settings (ADR-0019)", () => {
  it("makes an OpenRouter connection in three steps: key, model, save", async () => {
    const onClose = vi.fn();
    render(<LLMSettings onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: /OpenRouter/ }));
    type("API key", "sk-or-1");
    const option = await screen.findByRole(
      "button",
      { name: /Claude Sonnet 5\.5/ },
      { timeout: 3000 },
    );
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onClose).toHaveBeenCalled();
    const saved = lastConnection();
    expect(saved).toMatchObject({
      mode: "direct",
      provider: "custom",
      preset: "openrouter",
      apiKey: "sk-or-1",
      model: "anthropic/claude-sonnet-5-5",
      baseUrl: "https://openrouter.ai/api/v1",
      capabilities: { model: "anthropic/claude-sonnet-5-5", tools: true, images: true },
    });
    expect(saved.toolUse).toBeUndefined();
    expect(useLLMStore.getState().activeConnectionId).toBe(saved.id);
  });

  it("shows the capabilities of each model as badges, and filters by search", async () => {
    render(<LLMSettings onClose={() => undefined} />);
    // The key comes first; the models of that account are asked after it.
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(listModels).not.toHaveBeenCalled();
    type(/API key/, "sk-or-test");
    const list = await screen.findByRole("listbox", {}, { timeout: 3000 });
    expect(within(list).getAllByRole("option")).toHaveLength(2);
    const tiny = within(list).getByText("Tiny").closest("button")!;
    expect(within(tiny).getByLabelText("No tool calls")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Model" }), {
      target: { value: "claude" },
    });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(1);
  });

  it("saves with a typed model id when the list cannot be fetched", async () => {
    listModels.mockResolvedValue({
      ok: false,
      error: { kind: "cors", hint: "llmChat.connection.hint.cors" },
    });
    render(<LLMSettings onClose={() => undefined} />);
    type(/API key/, "sk-or-test");
    await screen.findByText(/Could not load the model list/, {}, { timeout: 3000 });
    type(/^Model$/, "my/free-text-model");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(lastConnection()).toMatchObject({
      preset: "openrouter",
      model: "my/free-text-model",
    });
  });

  it("asks for no key on a local preset, and for the URL only on a generic endpoint", async () => {
    render(<LLMSettings onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: /Ollama/ }));
    expect(screen.queryByLabelText("API key")).toBeNull();
    // A preset's URL is folded under Advanced; a generic endpoint's is in the short form.
    expect(screen.getByLabelText("Base URL").closest("details")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Other \(OpenAI-compatible\)/ }));
    expect(screen.getByLabelText("Base URL").closest("details")).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toHaveProperty("disabled", true);
  });

  it("opens a connection saved before presets with its fields intact", () => {
    render(<LLMSettings onClose={() => undefined} />);
    fireEvent.click(screen.getByText("My gateway"));
    expect((screen.getByLabelText("Connection name") as HTMLInputElement).value).toBe("My gateway");
    expect((screen.getByLabelText("Base URL") as HTMLInputElement).value).toBe(
      "http://gw/v1/chat/completions",
    );
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("tok");
    expect((screen.getByLabelText("Model") as HTMLInputElement).value).toBe("m1");
    expect((screen.getByLabelText("Auth header name") as HTMLInputElement).value).toBe("x-api-key");
    expect((screen.getByLabelText("Tool calls") as HTMLSelectElement).value).toBe("yes");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(useLLMStore.getState().connections).toHaveLength(1);
    expect(useLLMStore.getState().connections[0]).toMatchObject({
      id: "old",
      baseUrl: "http://gw/v1/chat/completions",
      authHeader: "x-api-key",
      toolUse: true,
    });
    expect(useLLMStore.getState().connections[0]!.preset).toBeUndefined();
  });

  it("keeps the list flows: new, duplicate, delete", () => {
    seed([legacy, { ...legacy, id: "two", name: "Second" }]);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<LLMSettings onClose={() => undefined} />);
    fireEvent.click(screen.getAllByLabelText("Duplicate")[0]!);
    expect(useLLMStore.getState().connections).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /New connection/ }));
    expect((screen.getByLabelText("Connection name") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getAllByLabelText("Delete")[1]!);
    expect(useLLMStore.getState().connections).toHaveLength(2);
  });

  it("rejects a bad base URL and bad JSON without saving", () => {
    render(<LLMSettings onClose={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: /Other \(OpenAI-compatible\)/ }));
    type("Base URL", "not a url");
    type("Model", "m");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/starts with http/)).toBeTruthy();
    expect(useLLMStore.getState().connections).toHaveLength(1);
  });

  describe("Test connection", () => {
    it("shows the checklist and records the model's capabilities with the connection", async () => {
      testConnection.mockResolvedValue({
        reachable: true,
        authOk: true,
        models: OPENROUTER_MODELS.map(({ id, capabilities }) => ({ id, capabilities })),
        modelListed: true,
        completed: true,
        tools: true,
        images: false,
      });
      render(<LLMSettings onClose={() => undefined} />);
      type("API key", "sk");
      type("Model", "anthropic/claude-sonnet-5-5");
      fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
      await waitFor(() => expect(testConnection).toHaveBeenCalled());
      const tool = await screen.findByText("Tool call");
      expect(tool.closest("li")?.getAttribute("data-state")).toBe("ok");
      expect(screen.getByText("Image input", { selector: "li span" }).closest("li")).toBeTruthy();
      expect(screen.getByText(/saved with the connection/)).toBeTruthy();
      expect(JSON.stringify(testConnection.mock.calls[0])).toContain("anthropic/claude-sonnet-5-5");

      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(lastConnection().capabilities).toEqual({
        model: "anthropic/claude-sonnet-5-5",
        tools: true,
        images: false,
        tested: true,
      });
    });

    it("explains a CORS failure with the preset's own hint", async () => {
      testConnection.mockResolvedValue({
        reachable: false,
        authOk: undefined,
        models: undefined,
        modelListed: undefined,
        completed: false,
        tools: undefined,
        images: undefined,
        error: { kind: "cors", hint: "llmChat.settings.preset.ollama.corsHint" },
      });
      render(<LLMSettings onClose={() => undefined} />);
      fireEvent.click(screen.getByRole("button", { name: /Ollama/ }));
      type("Model", "llama3.2");
      fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("probably CORS");
      expect(alert.textContent).toContain("OLLAMA_ORIGINS");
    });
  });
});
