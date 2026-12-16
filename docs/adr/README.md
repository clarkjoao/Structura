# Architecture Decision Records

ADRs record **long-term decisions** and the trade-offs behind them, so future
contributors change them knowingly rather than accidentally.

## When to write one

Write an ADR when a decision (a) is expensive to reverse, (b) constrains many
future changes, or (c) keeps being re-asked. Do **not** write ADRs for
implementation details, reversible choices, or anything a spec already
decides — a spec's "Architecture" section may *produce* an ADR if it makes a
platform-level commitment.

## Format

One file: `NNNN-short-slug.md` with sections **Status** (Proposed / Accepted
/ Superseded by NNNN), **Context**, **Decision**, **Consequences** (including
the negative ones — an ADR without downsides is advertising, not a record).
Amendments append; history is never rewritten. Status changes go through PR
review like code.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-react-flow.md) | React Flow as canvas renderer, behind a canvas abstraction | Accepted |
| [0002](0002-zustand-store.md) | Zustand + Immer slice store | Accepted |
| [0003](0003-canvas-domain-separation.md) | The canvas is domain-agnostic | Accepted |
| [0004](0004-diagram-model.md) | Diagrams as source of truth today; model-as-index as the evolution path | Accepted |
| [0005](0005-extension-philosophy.md) | Registries + descriptors as the extension mechanism | Accepted |
| [0006](0006-interchange-strategy.md) | Import/export as pure boundary converters | Accepted |
| [0007](0007-local-first-persistence.md) | Local-first persistence behind a storage port | Accepted |
| [0008](0008-product-positioning.md) | Product positioning | Accepted |
| [0009](0009-export-core-sharing.md) | Shared draw.io export core with a neutral IR | Accepted |
| [0010](0010-element-registry.md) | Element registry as the single owner of canvas types | Accepted |
| [0011](0011-collaboration-server-authority.md) | Live sessions: the relay's store is the source of truth during a session | Accepted |
| [0012](0012-go-relay-and-serverless.md) | A Go relay, long-lived or serverless, with Redis optional | Accepted |
| [0013](0013-diagram-reading-direction.md) | A diagram declares its reading direction: left-to-right or top-to-bottom | Accepted |
| [0014](0014-diagram-kinds.md) | Diagram kinds: metadata that guides construction over an ordinary diagram | Accepted |
| [0015](0015-languages-as-contributions.md) | Text languages are contributions: the host knows no architecture language | Proposed |
| [0016](0016-agent-bridge.md) | AI agents reach Structura through a local MCP bridge the user opens | Proposed |
| [0017](0017-typed-catalog-first-agent-diagrams.md) | Agents draw typed, catalog-first diagrams: meaningful panels, guided targets, their own icons | Proposed |
| [0018](0018-host-api-one-contract-many-transports.md) | Structura is a host-agnostic engine: one host API, many transports, the chat as one client | Proposed |
| [0019](0019-llm-connections-presets-and-external-agents.md) | LLM connections are presets over three wire protocols; external agents drive Structura, they are not models | Proposed |
| [0020](0020-one-viewmode-a-view-library.md) | One viewmode: `@structura/view`, the read-only canvas as a library, and the shells around it | Accepted |
