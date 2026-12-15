# Live check: E.4 (connections) and E.2 (the chat as an agent)

A script for the two checks that need a real model, which no test can stand in for. It takes about
an hour. Do **E.4 first**: it proves the connection works, and E.2 needs one.

Closes: `llm-connections-and-agents` **E.4** and `agent-chat-host-api` **E.2**. When done, tick them
and paste the results table (the end of this page) under them.

## What this does not cover

Nothing here has run with a real key before: only preflights and error responses were measured
(`design.md` §8). Three things are therefore **unproven**, and these steps are where they get
proven: that a **valid key's success response** carries the CORS headers the browser needs, that a
real model's **tool calls** drive the drawing loop, and that the OpenAI **Responses** adapter (off
today) works. If one of them fails, the "If it fails" lines say what to record. A failure is a
useful result; do not tune around it.

## 0. Setup

- Start the app: `npm run dev` (it serves `http://localhost:8080`). Use a **normal window** and keep
  the tab in front: a background tab cannot paint a screenshot (the agent says so when it happens).
- Pick the model you will use. Any of these is enough for E.4; **E.2 needs a model that takes tool
  calls**, ideally a strong one.
  - **OpenRouter** (recommended): a key from <https://openrouter.ai/keys>. A model whose badge says it
    takes tool calls, and, for the image part of E.2, one that takes image input.
  - **Ollama** (no key, nothing leaves your machine): `ollama serve`, and a model that takes tools
    (the list shows it). If the browser refuses the connection, start Ollama with
    `OLLAMA_ORIGINS=http://localhost:8080` (Ollama's own setting; not measured here).
  - **Anthropic** or **OpenAI** keys work too and are the better test of the CORS note below.
- Open DevTools → **Network** and **Console** before you start. You will want them if a step fails.
- Spend: a saga drawing is a handful of model calls with a screenshot each. Cap the key's budget if
  the provider lets you.

## E.4 — connect, test, one agent turn

### 4.1 Create the connection

1. Open the chat (the floating button, **Open chat assistant**) → the gear → **LLM Settings**.
2. **New connection** (or **Manage connections…** in the model selector). Under **Provider** pick your
   preset: **OpenRouter**, **OpenAI**, **Anthropic**, **Ollama**…
3. **Expect:** the form is short: the connection name, the key, the model. Nothing else is asked up
   front (the base URL, the auth header and the extra headers are under **Advanced**).
4. **Do not paste the key yet.** Look at the **Model** field. **Expect** the hint "Paste your API key
   above and the models of that account are listed here. You can also type a model id." and **no
   list**. (Ollama and LM Studio need no key, so their models list at once.)
5. Paste the key. **Expect** "Loading models…" about 0.7 s after you stop typing, then the models of
   that account, with **badges** for tool calls and image input where the provider says them. The
   count is shown (OpenRouter's list is several hundred).
   - **If it fails:** the amber line "Could not load the model list". Record the Network entry for
     `/models`: status, and whether the browser blocked it (a red CORS error, no status) or the server
     answered (401/403). Typing the model id by hand still works.

### 4.2 Pick a model and Test connection

1. Search the list, pick a model. **Expect** the capability badges under the field.
2. **Test connection.** **Expect** a list of steps, each **OK**, **Failed**, **Not known** or
   **Not checked**: _Server reachable_, _Key accepted_, _Model list_, _Model found_, _Tool call_,
   _Image input_.
3. **Expect, with a real key:** every step **OK**, or **Not known** for image input on a model that
   does not say. _Tool call_ **OK** is what lets the chat draw.
4. **Expect:** a line saying the result was recorded as this model's capabilities and saved with
   the connection.
5. Check three failure messages while you are here (each is a few seconds):
   - Change the key by one character and test: **Key accepted → Failed**, with the hint about the key.
   - Put a model id that does not exist: **Model found → Failed**.
   - (OpenAI only, optional) a wrong key may show as **Blocked by the browser (probably CORS)**: OpenAI
     answers a 401 to the call without the CORS header. That is known (`design.md` §8), not a bug;
     the list step reports the real auth failure.
6. Put the right values back and **Save**. The connection shows **Active**.

   - **If _Server reachable_ or the model list fails with a CORS error on a valid key:** the success
     path lacks the headers. **Stop and record it** (provider, the failing request, the response
     headers from DevTools). This is the most valuable negative result of the whole check.

### 4.3 One agent turn

1. Make sure the connection is the active one (the model selector shows it). Open a **new empty
   diagram** so there is something to see.
2. **Expect no "Simple edits only" notice** above the composer. If you see it, the connection is
   being treated as having no tool calls: open **Connection settings** from it and read the reason.
3. Send a small, concrete request:

   > Desenhe o contexto de um checkout: um cliente, uma API de pedidos e um banco de dados. Valide o
   > texto antes de desenhar e confira o resultado.

4. **Expect, in the thread, as it happens:** steps with their own lines, in roughly this order:
   _Checked where it is_ → _Looked up the languages_ → _Read the language guide_ → _Validated the
   text_ → _Drew_ → _Looked at the diagram_ (with the screenshot). Not a block of JSON.
5. **Expect on the canvas:** the elements, **marked as a proposal**, and a card with **Keep** and
   **Discard**. Click **Keep**, then **undo** (Ctrl/Cmd+Z): the drawing goes away in one step.
6. **Expect after the turn:** hover the reply's timestamp: it adds the tokens used ("N tokens in · M out").
7. Click the stop button during a second turn: **Expect** "Stopped." and nothing half-applied.
8. Reload the page and reopen the thread: the steps are still there (they persist).

- **If no step appears and the model just writes text:** the model is not using its tools. The
  **No tool call came back** notice should offer **Mark as not supporting tools**: take it, and
  record the model and the reply.
- **If the steps appear but the drawing is poor:** that is a result about the model, not the
  connection; record it for E.2.

### 4.4 OpenAI Responses (only with an OpenAI key; optional)

The adapter is written and **off** (`OPENAI_RESPONSES_ENABLED = false`,
`src/features/llm/agent/model-adapter.ts`). To try it:

1. Set the constant to `true` locally (do not commit yet), reload, use the **OpenAI** preset with a
   reasoning-capable model, and repeat 4.3.
2. **Expect** the same steps and a drawing. Watch the Network tab: the call goes to `/v1/responses`.
3. **If a turn fails with an error about reasoning items or a missing item:** that is the risk the
   design flagged (a stateless call with a reasoning model may need its reasoning items sent back).
   Record the error text and leave the constant `false`.
4. If it works end to end, tell me: turning it on is the change of that one line plus a test.

## E.2 — the saga brief through the chat, against the MCP

This compares the chat (the agent loop in the app) with an external agent on the same brief. The point
is not identical pictures but **the same kind of result**: the skill is the same in both.

### 2.1 The brief

Paste this into the chat on a new empty diagram. It is the checkout saga the agent work was built
around (orchestration, with a pivot and compensations):

> Estou preparando uma aula sobre sagas de orquestração em um checkout de e-commerce. Preciso de
> quatro visões do mesmo sistema, cada uma em seu próprio diagrama:
>
> 1. **Containers na AWS.** O cliente finaliza a compra no API Gateway, que inicia um orquestrador
>    (AWS Step Functions). O orquestrador coordena: Pedidos (Go no Amazon ECS, com DynamoDB),
>    Estoque (AWS Lambda, com DynamoDB), Pagamento (AWS Lambda, com Amazon RDS), Nota fiscal (AWS
>    Lambda, que emite na prefeitura/SEFAZ) e Notificação (Amazon SNS).
> 2. **Fluxo de valor** da compra, com raias por responsável (Cliente, Pedidos, Estoque, Pagamento,
>    Pós-venda) e fases: transações compensáveis (cria pedido, reserva estoque), pivô (cobra) e
>    retentáveis (emite nota, notifica). Se o estoque falhar ou o pagamento for recusado, o pedido é
>    cancelado e o estoque reposto.
> 3. **Mapa de contextos** (DDD) entre Pedidos, Estoque, Pagamento e Fiscal, com os padrões entre
>    eles.
> 4. **Quanta**: cada serviço com seu banco como uma unidade implantável, e o barramento de eventos
>    entre elas.
>
> Use os ícones do catálogo da nuvem onde der, valide antes de desenhar e olhe cada resultado antes
> de dizer que terminou.

**Expect:** the agent makes **several diagrams** (one per view), each validated, drawn and looked
at. It can take more than one turn: the loop stops after **12 steps** and says so ("I stopped after
12 steps…"); answer "continue" and it carries on. That is by design, not a failure.

### 2.2 What to look at, view by view

| View         | A good result has                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Containers   | catalog icons (Lambda, DynamoDB, RDS, ECS, SNS, Step Functions) instead of plain boxes; a system boundary; the technology on each; the SEFAZ as an external system |
| Value stream | **lanes** and **phases** (a guided journey), a decision for the stock and for the payment, the compensation path back, accents intact in the phase names           |
| Context map  | bounded contexts as outlined panels, relationships **labelled with a DDD pattern**, upstream to the left                                                           |
| Quanta       | each service and its database in its own quantum panel, with the legend entry                                                                                      |

For the value stream and the context map the agent should ask for the specific kinds
(`kind: "guided"` / `"value-stream"` / `"context-map"`); you will see it in the step's Details. Plain
flowcharts for them are a miss worth recording.

### 2.3 Compare with the MCP

1. Build the bridge once: `cd mcp && npm install && npm run build`.
2. Register it with your external agent (Claude Code shown; the OpenCode recipe is in
   `docs/guides/ai-agents.md`):
   `claude mcp add structura -- node /absolute/path/to/Structura/mcp/dist/index.js`
3. In that agent, ask for `structura_status`, open the **pairing link** it prints in a **second tab**
   of the app (the chat's own diagrams are in the first), and give it the **same brief**.
4. Compare, view by view: icons, panels and lanes, labels, whether it validated first, whether it
   looked at its screenshot, and how many steps it took.

**Expect** the same kinds of mistakes and the same strengths, since both read one skill
(`structura-architect`) through the same host API. A systematic difference (the chat never uses the
catalog icons, or never passes `kind`) points at the chat's prompt or tools.

### 2.4 Vision (a model that takes images)

With a model whose badge says **image input**, look at the agent's _Looked at the diagram_ step: the
screenshot should be **sent to the model** (it can then correct itself: "the label overlaps, I'll
move it"). With a model that does not take images, the screenshot is shown to you and described to
the model as text only. Record which you had.

### 2.5 Review and undo

- Everything the chat draws is a **proposal**: **Keep** applies it as one undo step, **Discard**
  removes it. Try both on two of the four diagrams.
- Turn on **Review what agents draw** (the agent chip or the chat settings) and have the external
  agent draw one thing: it should now arrive as a proposal too.

## Record the results

Copy this table under the two tasks. One line each; "n/a" for what you did not run.

```
Date: …           Model/provider: …           App commit: …

E.4
- New connection form short; model list waits for the key ........ ok / not ok
- Model list loaded (count, badges) ........................... ok / failed: …
- Test connection steps (reachable/key/list/model/tool/image) ..... …/…/…/…/…/…
- Wrong key and unknown model reported correctly ................. ok / …
- Agent turn: steps shown, proposal, Keep, undo, tokens, stop .... ok / …
- Persisted after reload ......................................... ok / …
- No-tool model: "No tool call came back" notice ................. ok / n/a
- OpenAI Responses (flag on) ..................................... works / error: … / n/a
- CORS on a valid key's success response ......................... ok / blocked: …

E.2
- Brief: diagrams made / steps taken / needed "continue" ......... …
- Containers (catalog icons, boundary) ........................... ok / …
- Value stream (lanes, phases, compensation, kind used) .......... ok / …
- Context map (contexts, patterns, direction, kind used) ......... ok / …
- Quanta (panels, legend) ........................................ ok / …
- Same brief through the MCP: systematic differences ............. none / …
- Vision (screenshot sent to the model) .......................... yes / no (model without images)
- Keep / Discard / undo / Review setting .......................... ok / …

What did not work, in your words: …
```

## If something fails, send me

The table, the model id, and for any failing request the **Network entry** (URL, status, response
headers) or the **Console** error. Do not paste the key. With that I can tell a CORS or protocol
problem (a fix in the app) from a model that does not use tools (a note in the docs), and turn the
Responses adapter on or leave it off.
