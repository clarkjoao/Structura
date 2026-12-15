# Tasks

## A. Host API core and the direct transport

- [x] A.1 `host-api/protocol.ts`: method map, `HOST_API_VERSION`, `Scope`, `forbidden`; `agent-bridge/protocol.ts` re-exports; `mcp/src/protocol.ts` synced with the version. Verify: protocol-sync test
- [x] A.2 `host-api/api.ts`: `createHostApi(deps)` with the scope check over today's handlers; `client.ts` uses it. Verify: the bridge e2e suite passes unchanged
- [x] A.3 `direct` transport. Verify: the same `diagrams.get` through direct and WebSocket returns equal results; a call outside the scopes is `forbidden` and changes nothing
- [x] A.4 Version in `hello`/`welcome`; a peer announcing an unknown major is refused. Verify: bridge test

## B. Review

- [x] B.1 `render` takes `review`; the effective mode from the tab's policy; `propose` registers a pending suggestion and preview with Keep / Discard (undo-step discard). Verify: store test (discard leaves no extra undo step) and e2e
- [x] B.2 Setting "review what agents draw": `kvStorage`, the agent chip's menu, the chat settings, i18n en and pt-BR. Verify: policy wins over `review: "apply"`
- [x] B.3 `structura_render` MCP input and result (`proposal`). Verify: mcp tool-list test and README

## C. Chat agent loop

- [x] C.1 `ModelAdapter` and the event type; Anthropic adapter with tool use and image blocks (partial JSON arguments assembled). Verify: stream tests with recorded SSE
- [x] C.2 OpenAI-compatible adapter (also `custom`) and the proxy pass-through; `supports` from the model preset. Verify: adapter tests
- [x] C.3 `run-turn.ts`: loop, `MAX_STEPS = 12`, abort, tool errors as results, usage. Verify: fake-adapter tests (draw and check, validation error, step limit, stop)
- [x] C.4 Tools: the host API under the MCP names plus a local `structura_status`; render forced to `propose`; tool results never as user or system text. Verify: tools test and the injection scenario
- [x] C.5 Prompt: bundle `mcp/skills/structura-architect` with `?raw`, append the chat lines; the guard test between skill tool names and chat tools. Verify: guard test
- [x] C.6 `store.ts`: take the agent path when `supports.tools`, else the envelope path untouched. Verify: store tests for both paths

## D. Chat UI and persistence

- [x] D.1 `ChatMessage.parts`, `llm-threads-idb` `v: 2`, thumbnails at most 640 px; old records read as before. Verify: idb migration test
- [x] D.2 `useAssistantUIAdapter` maps parts to assistant-ui tool-call parts; `ToolCallView` for render, validate and screenshot; the proposal card; Stop; token usage. Verify: component tests
- [x] D.3 i18n en and pt-BR for every new string. Verify: the i18n coverage test

## E. Vision

- [x] E.1 Screenshot as an image part when `supports.images`, text otherwise; image parts in both adapters. Verify: adapter tests
- [ ] E.2 (script: [../llm-connections-and-agents/live-check.md](../llm-connections-and-agents/live-check.md)) Manual check with a real key: the saga brief through the chat, compared with the MCP result

## F. postMessage transport

- [x] F.1 `STRUCTURA_HOST_CALL` / `STRUCTURA_HOST_RESULT` in `embed/editor/protocol.ts`; `EmbedEditor` answers under the origin's scopes; `show()` a no-op in the embed. Verify: protocol tests (read-only host gets `forbidden` on render; an unlisted origin gets no answer)
- [x] F.2 `VITE_EMBED_ALLOWED_ORIGINS` accepts `origin=scope+scope`; a bare origin is `read`. Verify: parser test and `docs/guides/embedding.md`

## G. Docs and checks

- [x] G.1 ADR-0018 (Proposed), `docs/guides/ai-agents.md`, `docs/concepts/ai-integration.md` (the patch contract section now points to review), `extension-points.md`, CHANGELOG
- [x] G.2 Full gates: typecheck, lint, prettier, tests, build; `mcp` build and tests; `plugins:sync-check`
- [x] G.3 Live check in a real browser: a chat turn that draws, proposes and screenshots; Keep and Discard; the MCP path still applies directly
