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
7. Context map (DDD) — `C4Container` with bounded contexts
8. Quanta — `architecture-beta` with quantum groups
9. What Structura does not draw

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

## 7. Context map (DDD) — `C4Container` with bounded contexts

**For** architects and domain experts. The bounded contexts and how their models relate.
**Holds** one `Boundary(alias, "Name", "bounded context")` per context, holding the containers
that implement it. Structura draws each as a bounded-context panel (its own outline, in the
legend).

**One `Rel` per pair of contexts, from upstream to downstream** — the way the model flows, which
is how context maps are read. The label is the relationship and what the downstream side does
about it: `customer / supplier`, `upstream / downstream (OHS)`, `published language`,
`conformist`, `customer / supplier · ACL`, `shared kernel`, `partnership`. Keep it under about
28 characters: the canvas cuts longer edge labels. An
anticorruption layer or a conformist is the downstream end of a relationship, not a second one:
never draw the same pair in both directions. Two arrows between two contexts make a cycle, and
the layout then has no left-to-right order to follow. Its technology is the integration (`REST`,
`Kafka events`). A domain that holds several contexts is a plain `Boundary` around them:
Structura colours contexts by the panel they sit in.

**Draw the contexts flat unless the domain matters more than the layout.** A domain panel around
some contexts, with other contexts outside it, makes the layout put those outside contexts in a
column beyond the whole panel: the arrows detour around it and the map reads diagonally. Drawn
flat (every context a top-level panel), the upstream context sits on the left and each downstream
one gets its own row and its own arrow. Name the domain in the description (`"bounded context
· Sales"`) when you need it, and wrap contexts in a domain panel only when all of the
relationships of those contexts stay inside it.

```mermaid
C4Container
  title Checkout — Context map
  Boundary(ordering, "Ordering", "bounded context") {
    Container(orders, "Orders API", "Go, Amazon ECS")
  }
  Boundary(catalog, "Catalog", "bounded context") {
    Container(products, "Catalog API", "AWS Lambda")
  }
  Boundary(payments, "Payments", "bounded context") {
    Container(pay, "Payments API", "AWS Lambda")
  }
  Boundary(shipping, "Shipping", "bounded context") {
    Container(ship, "Shipping service", "Go, Amazon ECS")
  }
  Rel(catalog, ordering, "upstream / downstream (OHS)", "REST")
  Rel(payments, ordering, "customer / supplier · ACL", "REST")
  Rel(ordering, shipping, "published language", "Amazon EventBridge events")
```

## 8. Quanta — `architecture-beta` with quantum groups

**For** architects weighing coupling and deployment. An architecture quantum is what deploys
independently with everything it needs to work: its service **and its data**.
**Holds** one `group <id>(quantum)[Name]` per quantum, with its service and its store inside, and
the links between quanta. Shared infrastructure (a broker, a gateway) sits outside every quantum:
a store inside two quanta means they are really one. Write the cloud services with catalog icons.
Say in your report which links are synchronous (they couple the quanta at run time) and which
are asynchronous: this syntax has no edge labels.

```mermaid
architecture-beta
  group orders(quantum)[Ordering quantum]
  group pay(quantum)[Payments quantum]
  group ship(quantum)[Shipping quantum]
  service ordersApi(logos:aws-ecs)[Orders API] in orders
  service ordersDb(logos:aws-dynamodb)[Orders DB] in orders
  service payApi(logos:aws-lambda)[Payments API] in pay
  service payDb(logos:aws-rds)[Payments DB] in pay
  service shipApi(logos:aws-ecs)[Shipping service] in ship
  service shipDb(logos:aws-dynamodb)[Shipments DB] in ship
  service bus(logos:aws-eventbridge)[Event bus]
  ordersApi:R --> L:ordersDb
  payApi:R --> L:payDb
  shipApi:R --> L:shipDb
  ordersApi:B --> T:payApi
  ordersApi:R --> L:bus
  bus:R --> L:shipApi
```

## 9. What Structura does not draw

- `journey` and `swimlane-beta` without `kind: "guided"`: the language path refuses them.
- `classDiagram`, `stateDiagram-v2`, `block`, and non-architecture charts (gantt, pie, mindmap…).
- Styling of any kind: Structura uses its own theme and layout, which is the point.
