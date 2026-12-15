import { describe, expect, it, vi } from "vitest";
import { recordedFromTest, testConnection, type TestConnectionResult } from "./test-connection";

const KEY = "sk-or-SECRET-KEY-123456";
const source = {
  provider: "custom",
  preset: "openrouter",
  baseUrl: "https://openrouter.ai/api/v1",
  apiKey: KEY,
  model: "a/b",
} as const;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const LIST = {
  data: [
    {
      id: "a/b",
      supported_parameters: ["tools"],
      architecture: { input_modalities: ["text", "image"] },
    },
  ],
};
const TOOL_REPLY = {
  choices: [
    { message: { tool_calls: [{ id: "1", function: { name: "ping", arguments: "{}" } }] } },
  ],
};
const PROSE_REPLY = { choices: [{ message: { content: "pong" } }] };

/** A fake endpoint: one handler for the list (GET) and one for the completion (POST). */
function fake(
  list: () => Response | Promise<Response>,
  completion: () => Response | Promise<Response>,
) {
  return vi.fn(async (_url: unknown, init?: RequestInit) =>
    init?.method === "POST" ? completion() : list(),
  ) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const noKey = (result: TestConnectionResult) => expect(JSON.stringify(result)).not.toContain(KEY);

describe("testConnection", () => {
  it("passes: list, key accepted, a tool call came back", async () => {
    const result = await testConnection(source, {
      fetchImpl: fake(
        () => json(LIST),
        () => json(TOOL_REPLY),
      ),
    });
    expect(result).toMatchObject({
      reachable: true,
      authOk: true,
      modelListed: true,
      completed: true,
      tools: true,
      images: true,
    });
    expect(result.error).toBeUndefined();
    expect(result.models).toHaveLength(1);
    noKey(result);
  });

  it("sends one dummy tool to the chosen model, with the key in the header only", async () => {
    const fetchImpl = fake(
      () => json(LIST),
      () => json(TOOL_REPLY),
    );
    await testConnection(source, { fetchImpl });
    const post = fetchImpl.mock.calls.find(
      (c: unknown[]) => (c[1] as RequestInit).method === "POST",
    );
    expect(post?.[0]).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse((post?.[1] as RequestInit).body as string);
    expect(body.model).toBe("a/b");
    expect(body.tools).toHaveLength(1);
    expect(body.stream).toBe(false);
    expect(JSON.stringify(body)).not.toContain(KEY);
  });

  it("a model that answers in prose has no tools", async () => {
    const result = await testConnection(source, {
      fetchImpl: fake(
        () => json(LIST),
        () => json(PROSE_REPLY),
      ),
    });
    expect(result).toMatchObject({ completed: true, tools: false });
    expect(result.error).toBeUndefined();
  });

  it("a gateway with no model list still tests the completion", async () => {
    const result = await testConnection(source, {
      fetchImpl: fake(
        () => json({}, 404),
        () => json(TOOL_REPLY),
      ),
    });
    expect(result).toMatchObject({
      reachable: true,
      models: undefined,
      completed: true,
      tools: true,
    });
    expect(result.error).toBeUndefined();
  });

  describe("failure kinds", () => {
    it("cors: a blocked list is TypeError, with the preset's hint", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => {
            throw new TypeError("Failed to fetch");
          },
          () => json(TOOL_REPLY),
        ),
      });
      expect(result).toMatchObject({
        reachable: false,
        error: { kind: "cors", hint: "llmChat.settings.preset.openrouter.corsHint" },
      });
      noKey(result);
    });

    it("cors: Ollama's hint names its own setting", async () => {
      const result = await testConnection(
        { ...source, preset: "ollama", baseUrl: "http://localhost:11434/v1", apiKey: "" },
        {
          fetchImpl: fake(
            () => {
              throw new TypeError("Failed to fetch");
            },
            () => json({}),
          ),
        },
      );
      expect(result.error).toMatchObject({
        kind: "cors",
        hint: "llmChat.settings.preset.ollama.corsHint",
      });
    });

    it("cors: a blocked completion after a list that worked", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => json(LIST),
          () => {
            throw new TypeError("Failed to fetch");
          },
        ),
      });
      expect(result).toMatchObject({ reachable: true, completed: false, error: { kind: "cors" } });
    });

    it("auth: the list refuses the key", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => json({ error: `bad key ${KEY}` }, 401),
          () => json({}),
        ),
      });
      expect(result).toMatchObject({
        reachable: true,
        authOk: false,
        error: { kind: "auth", status: 401 },
      });
      noKey(result);
    });

    it("auth: the completion refuses the key although the list was public", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => json(LIST),
          () => json({ error: `no ${KEY}` }, 403),
        ),
      });
      expect(result).toMatchObject({
        authOk: false,
        completed: false,
        error: { kind: "auth", status: 403 },
      });
      noKey(result);
    });

    it("network: a failure that is not a fetch TypeError, and a timeout", async () => {
      const refused = await testConnection(source, {
        fetchImpl: fake(
          () => {
            throw new Error(`connect ECONNREFUSED using ${KEY}`);
          },
          () => json({}),
        ),
      });
      expect(refused).toMatchObject({ reachable: false, error: { kind: "network" } });
      noKey(refused);

      const timeout = await testConnection(source, {
        timeoutMs: 5,
        fetchImpl: vi.fn(async (_url: unknown, init?: RequestInit) => {
          if (init?.method !== "POST") return json(LIST);
          return new Promise<Response>((_resolve, reject) =>
            init.signal?.addEventListener("abort", () =>
              reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
            ),
          );
        }) as unknown as typeof fetch,
      });
      expect(timeout.error).toMatchObject({
        kind: "network",
        hint: "llmChat.connection.hint.timeout",
      });
    });

    it("http: the model does not exist", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => json(LIST),
          () => json({ error: "No such model" }, 404),
        ),
      });
      expect(result).toMatchObject({
        reachable: true,
        completed: false,
        error: { kind: "http", status: 404, hint: "llmChat.connection.hint.notFound" },
      });
    });

    it("http: a server error, with the detail redacted", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => json(LIST),
          () => new Response(`boom for ${KEY}`, { status: 500 }),
        ),
      });
      expect(result.error).toMatchObject({ kind: "http", status: 500, detail: "boom for ***" });
      noKey(result);
    });

    it("http with tools false: the server refuses tools for this model", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => json(LIST),
          () => json({ error: "No endpoints support tool use" }, 404),
        ),
      });
      expect(result).toMatchObject({
        tools: false,
        completed: false,
        error: { kind: "http", hint: "llmChat.connection.hint.noToolSupport" },
      });
    });

    it("http: a reply that is not JSON", async () => {
      const result = await testConnection(source, {
        fetchImpl: fake(
          () => json(LIST),
          () => new Response("<html>", { status: 200 }),
        ),
      });
      expect(result.error).toMatchObject({
        kind: "http",
        hint: "llmChat.connection.hint.badReply",
      });
    });
  });

  it("asks for a model when there is none, without calling the completion", async () => {
    const fetchImpl = fake(
      () => json(LIST),
      () => json(TOOL_REPLY),
    );
    const result = await testConnection({ ...source, model: "" }, { fetchImpl });
    expect(result.error?.hint).toBe("llmChat.connection.hint.noModel");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("speaks Anthropic's Messages API for the Anthropic preset", async () => {
    const fetchImpl = fake(
      () => json({ data: [{ id: "claude-sonnet-5-5" }] }),
      () => json({ content: [{ type: "tool_use", id: "t", name: "ping", input: {} }] }),
    );
    const result = await testConnection(
      { provider: "anthropic", preset: "anthropic", apiKey: KEY, model: "claude-sonnet-5-5" },
      { fetchImpl },
    );
    expect(result).toMatchObject({ completed: true, tools: true, images: true });
    const post = fetchImpl.mock.calls.find(
      (c: unknown[]) => (c[1] as RequestInit).method === "POST",
    );
    expect(post?.[0]).toBe("https://api.anthropic.com/v1/messages");
    expect((post?.[1] as RequestInit).headers).toMatchObject({ "x-api-key": KEY });
    noKey(result);
  });

  it("the key is absent from every result, whatever the server echoes", async () => {
    const echo = `echo ${KEY} ${KEY}`;
    const scenarios: Array<[() => Response, () => Response]> = [
      [() => json({ error: echo }, 401), () => json({})],
      [() => json(LIST), () => json({ error: echo }, 401)],
      [() => json(LIST), () => json({ error: echo }, 500)],
      [() => json(LIST), () => json({ error: echo }, 400)],
      [() => json({ error: echo }, 500), () => json({ error: echo }, 500)],
    ];
    for (const [list, completion] of scenarios) {
      const result = await testConnection(source, { fetchImpl: fake(list, completion) });
      noKey(result);
    }
  });
});

describe("recordedFromTest", () => {
  const base: TestConnectionResult = {
    reachable: true,
    authOk: true,
    models: undefined,
    modelListed: undefined,
    completed: true,
    tools: true,
    images: false,
  };
  it("records what a call showed, marked as tested", () => {
    expect(recordedFromTest("m", base)).toEqual({
      model: "m",
      tools: true,
      images: false,
      tested: true,
    });
  });
  it("records nothing when nothing was learned", () => {
    expect(recordedFromTest("m", { ...base, tools: undefined, images: undefined })).toBeNull();
  });
  it("does not call a list-only image answer tested", () => {
    expect(recordedFromTest("m", { ...base, tools: undefined })).toEqual({
      model: "m",
      images: false,
    });
  });
});
