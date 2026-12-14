# The views

What each view is for, what goes in it, and a template that Structura reads. The language guides
(`structura_get_guide`) are the authority on syntax; these templates follow them.

## Contents

1. System context — `C4Context`
2. Containers — `C4Container`
3. Deployment — `architecture-beta`
4. Key flow — `sequenceDiagram`
5. Data model — `erDiagram`
6. Process or value stream — `swimlane-beta` as a guided journey
7. What Structura does not draw

## 1. System context — `C4Context`

**For** everyone, first. The solution as one box, the people who use it, the systems around it.
**Holds** people, the solution as a `System`, external systems as `System_Ext`, and what flows
between them (`Rel` with a verb and, if useful, the protocol). No internals.

```mermaid
C4Context
  title Checkout — Context
  Person(customer, "Customer", "Buys on the web shop")
  Person(support, "Support agent")
  System(checkout, "Checkout", "Takes orders and payments")
  System_Ext(psp, "Payment provider", "Card payments")
  System_Ext(erp, "ERP", "Invoicing and stock")
  Rel(customer, checkout, "places orders", "HTTPS")
  Rel(support, checkout, "refunds orders", "HTTPS")
  Rel(checkout, psp, "charges cards", "REST")
  Rel(checkout, erp, "sends invoices", "events")
```

## 2. Containers — `C4Container`

**For** developers. What runs and stores data inside the solution.
**Holds** a `System_Boundary` with the solution's containers (apps, APIs, workers) with their
technology, stores as `ContainerDb`, queues/topics as `ContainerQueue`; the people and external
systems of the context view outside the boundary, **with the same aliases**.

**Write the cloud service as the technology** when it runs on one: `"AWS Lambda"`,
`"Amazon RDS"`, `"Amazon SQS"`, `"Google Pub/Sub"`, `"Azure Functions"`. Structura then draws the
container with that service's catalog icon, keeping its C4 name and description, and says so in
an `MMD_C4_CATALOG_SERVICE` note. A list works too (`"Go, Amazon ECS"`). A language or framework
alone (`"Go"`, `"React"`) keeps the C4 box. `$sprite="logos:aws-lambda"` forces an icon.

```mermaid
C4Container
  title Checkout — Containers
  Person(customer, "Customer")
  System_Ext(psp, "Payment provider")
  System_Boundary(checkout, "Checkout") {
    Container(web, "Web shop", "Next.js", "What the customer uses")
    Container(api, "Orders API", "Go, Amazon ECS", "Takes and tracks orders")
    Container(worker, "Payments worker", "AWS Lambda", "Charges and retries")
    ContainerDb(db, "Orders DB", "Amazon RDS")
    ContainerQueue(events, "Order events", "Amazon MSK")
  }
  Rel(customer, web, "uses", "HTTPS")
  Rel(web, api, "calls", "JSON/HTTPS")
  Rel(api, db, "reads and writes", "SQL")
  Rel(api, events, "publishes OrderPlaced")
  Rel(worker, events, "consumes OrderPlaced")
  Rel(worker, psp, "charges cards", "REST")
```

## 3. Deployment — `architecture-beta`

**For** operators and the cloud/platform team. Where each container runs.
**Holds** groups for the cloud boundaries that matter (account, VPC, subnet, cluster, region) and
the managed services with **catalog icons** (`references/icons.md`). Name each service after the
container it runs ("Orders API", not "ECS service 1"). Edges have no labels in this syntax: keep
the "what" in the containers view; here the edges say only "talks to".

```mermaid
architecture-beta
  group aws(cloud)[AWS sa-east-1]
  group vpc(cloud)[VPC] in aws
  group private(cloud)[Private subnets] in vpc
  service cdn(logos:aws-cloudfront)[Web shop CDN] in aws
  service gw(logos:aws-api-gateway)[Public API] in vpc
  service api(logos:aws-ecs)[Orders API] in private
  service worker(logos:aws-lambda)[Payments worker] in private
  service db(logos:aws-rds)[Orders DB] in private
  service events(logos:aws-msk)[Order events] in private
  cdn:R --> L:gw
  gw:R --> L:api
  api:R --> L:db
  api:B --> T:events
  events:R --> L:worker
```

Groups use the built-in `cloud` icon; services use catalog icons. An edge's sides (`L/R/T/B`) are
accepted but Structura decides the sides from the diagram's reading direction; an arrowhead on the
right means the data flows left to right.

## 4. Key flow — `sequenceDiagram`

**For** analysts and developers. One flow, step by step. One diagram per flow.
**Holds** the participants of that flow only (same names as the containers view), messages in
order, replies with `-->>`, `alt`/`opt`/`loop`/`par` for branches. Structura records it as a flow
the user can play step by step.

On the canvas a sequence shows only its participants and one connection per pair: the messages,
replies and branches live in the recorded flow (the Flows panel plays it). So its screenshot looks
sparse by design — check that every participant is there, not that every message is drawn, and do
not redraw it for that. Say in the report that the flow is played from the Flows panel.

```mermaid
sequenceDiagram
  title: Place an order
  participant Web as Web shop
  participant API as Orders API
  participant DB as Orders DB
  participant PSP as Payment provider
  Web->>API: POST /orders
  API->>DB: insert order
  API->>PSP: charge card
  alt approved
    PSP-->>API: approved
    API-->>Web: 201 order placed
  else declined
    PSP-->>API: declined
    API-->>Web: 402 payment declined
  end
```

## 5. Data model — `erDiagram`

**For** developers and data people. The main entities and their keys.
**Holds** entities with typed attributes (`PK`, `FK`, `UK`; `type?` for nullable) and their
relationships with cardinality. Keep to the entities the user cares about.

```mermaid
erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_LINE : contains
  CUSTOMER {
    uuid id PK
    string email UK
  }
  ORDER {
    uuid id PK
    uuid customer_id FK
    string status
    decimal total
  }
  ORDER_LINE {
    uuid id PK
    uuid order_id FK
    string sku
    int quantity
  }
```

Structura draws each entity as a table with its columns; it draws no line between tables, so it
writes each relationship (with its cardinality) into both tables' descriptions. Mention it in the
report.

## 6. Process or value stream — `swimlane-beta`, rendered with `kind: "guided"`

**For** business readers. Who does what, stage by stage, left to right.
**Holds** one `subgraph` per **lane** (a team, a role or a system); the steps inside the lane that
does them; decisions as `{}`; a start `([ ])` and an end `([ ])`. The value-stream **stages** are
phases: `%% phases: <node>=<Stage>, …` names the node each stage starts at.

Render and validate it with `kind: "guided"`: Structura draws a guided journey, with lanes,
phases and its own layout, instead of a flowchart. Do not name a node `end`.

```mermaid
swimlane-beta LR
  subgraph customer [Customer]
    placed([Places order])
    delivered([Receives order])
  end
  subgraph shop [Shop]
    validate[Validate cart]
    stock{In stock?}
    backorder[Back-order]
  end
  subgraph payments [Payments]
    charge[Charge card]
  end
  subgraph warehouse [Warehouse]
    pick[Pick and pack]
    ship[Ship]
  end
  placed --> validate --> stock
  stock -->|yes| charge
  stock -->|no| backorder
  charge --> pick --> ship --> delivered
  %% phases: placed=Capture, charge=Payment, pick=Fulfilment
```

## 7. What Structura does not draw

- `journey` and `swimlane-beta` without `kind: "guided"`: the language path refuses them.
- `classDiagram`, `stateDiagram-v2`, `block`, and non-architecture charts (gantt, pie, mindmap…).
- Styling of any kind: Structura uses its own theme and layout, which is the point.
