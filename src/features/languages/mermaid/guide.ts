/**
 * The Mermaid language's guide for agents (ADR-0015). English, Markdown. It describes what this
 * build of Structura reads, not Mermaid at large.
 */
export const MERMAID_GUIDE = `# Mermaid in Structura

Structura reads a documented subset of Mermaid. A block may be fenced (\`\`\`mermaid), may start
with front matter between \`---\` lines, and may carry \`%%\` comments. The first meaningful line
is the header, and it decides what the block becomes.

| Header | Where it goes | What it becomes |
| --- | --- | --- |
| \`flowchart LR\` / \`TD\` / ... | pasted on the canvas, the Import modal, \`importText\` (agents) | the same as the Flows import: process steps with their shapes, subgraph panels, connections |
| \`sequenceDiagram\` | pasted on the canvas, the Import modal, \`importText\` (agents) | participants, connections with their sync/async interaction, and one recorded flow (named by \`title\`) |
| \`flowchart LR\` / \`TD\` / \`TB\` / \`RL\` / \`BT\` | the Flows panel's import | process steps; subgraphs become panels; edges become connections |
| \`sequenceDiagram\` | the Flows panel's import | a recorded flow between the participants |
| \`architecture-beta\` | pasted on the canvas, the Import modal, \`importText\` | groups as nested panels, services as catalog elements by icon, junctions, connections |
| \`C4Context\`, \`C4Container\`, \`C4Component\`, \`C4Dynamic\`, \`C4Deployment\` | pasted on the canvas, the Import modal, \`importText\` | C4 person/system/container/component, boundaries and nodes as panels, \`Rel\` as connections with technology; \`C4Dynamic\` also a flow |
| \`erDiagram\` | pasted on the canvas, the Import modal, \`importText\` | database tables with typed columns and PK/FK/UK; relationships in the tables' descriptions |
| \`stateDiagram\` / \`stateDiagram-v2\` | pasted on the canvas, the Import modal, \`importText\` | states as rounded steps, composite states as nested panels, \`[*]\` as start/end, choice/fork/join; transitions as labelled connections |
| \`classDiagram\` | pasted on the canvas, the Import modal, \`importText\` | classes, interfaces and enums as containers listing their members; namespaces as panels; relationships as labelled connections |
| \`block-beta\` / \`block\` | pasted on the canvas, the Import modal, \`importText\` | blocks as steps in their shape, nested blocks as panels, arrows as connections (the cell grid is not kept) |
| \`swimlane-beta\`, \`flowchart\`, \`graph\` | pasted on a guided journey; agents render with \`kind: "guided"\` | lanes (top-level subgraphs), steps, decisions, ends; \`%% phases: node=Stage\` marks where each phase starts |
| \`journey\` | pasted on a guided journey; agents render with \`kind: "guided"\` | steps in order, the lane is the first actor |

## Flowchart

- Node shapes (Flows import): \`[text]\` rectangle, \`(text)\` rounded, \`([text])\` stadium,
  \`((text))\` start, \`{text}\` diamond, \`{{text}}\` hexagon, \`[(text)]\` cylinder, \`[[text]]\`
  subroutine, \`/text/\` parallelogram.
- On a guided journey: \`{}\` / \`{{}}\` decision, \`[()]\` data, \`[[]]\` subprocess, a start shape
  with no incoming edge is the entry and one with no outgoing edge an end.
- Edges: \`-->\`, \`==>\`, \`-.->\`, with \`|label|\` or \`-- label -->\`; the guided paste also reads
  \`---\` and \`&\` groups.
- A \`subgraph id [Label]\` ... \`end\` becomes a panel; a direction inside a subgraph is ignored.
- \`classDef\`, \`class\`, \`style\`, \`linkStyle\`, \`click\` are ignored.
- Chains such as \`a --> b --> c\` are read, with or without shapes and \`|labels|\`. Do not name a
  node \`end\`: Mermaid reads it as the end of a subgraph.

\`\`\`mermaid
flowchart LR
  placed([Order placed]) --> check{In stock?}
  check -- Yes --> ship[Ship order]
  check -- No --> back[Back-order]
  ship --> shipped([Shipped])
\`\`\`

## architecture-beta

\`\`\`mermaid
architecture-beta
  group vpc(cloud)[VPC]
  service api(logos:aws-ecs)[Orders API] in vpc
  service db(logos:aws-rds)[Orders DB] in vpc
  service queue(logos:aws-sqs)[Events]
  api:R --> L:db
  api:B --> T:queue
\`\`\`

- Icons name catalog services: \`logos:aws-<service>\` (or \`aws:<service>\`), \`logos:google-cloud-<service>\`,
  \`logos:azure-<service>\`, \`k8s:<kind>\`, matched by service id or name (\`lambda\`, \`s3\`, \`rds\`,
  \`cloudrun\`, \`functions\`, \`pod\`…). Prefer them: a service drawn with its catalog icon is what
  makes the diagram readable.
- \`icon:<name>\` draws the service with an icon of the user's icon library, by name (agents add
  one with \`structura_add_icon\`). A name the library does not have is reported in the import's
  warnings (\`MMD_ICON_UNKNOWN\`) and the service is drawn without it. In C4,
  \`$sprite="icon:<name>"\` does the same and keeps the C4 type.
- Built-in icons: \`server\` → container, \`database\`/\`disk\` → a cylinder step, \`internet\`/\`cloud\` →
  system. An icon Structura has no service for becomes a container naming the icon.
- A group's icon may say what it stands for: \`quantum\`, \`bounded-context\` (or \`bc\`),
  \`system\`, \`network\`. Structura then draws it as that kind of boundary, with its outline and a
  legend entry. \`cloud\` and other icons leave a plain group.
- Edge sides (\`L/R/T/B\`) are accepted and not kept; an arrowhead only on the left reverses the edge.
  Edges carry no label in this syntax.

## C4

\`\`\`mermaid
C4Container
  title Orders
  Person(customer, "Customer")
  System_Boundary(shop, "Shop") {
    Container(api, "Orders API", "Go", "Takes orders")
    ContainerDb(db, "Orders DB", "PostgreSQL")
  }
  Rel(customer, api, "places orders", "HTTPS")
  Rel(api, db, "reads and writes", "SQL")
\`\`\`

- Arguments are positional: \`Container(alias, label, technology, description)\`,
  \`System(alias, label, description)\`, \`Rel(from, to, label, technology)\`. \`$name=value\` arguments
  other than \`$sprite\`, styling calls and layout calls are ignored.
- \`_Ext\`, \`Db\` and \`Queue\` variants keep their C4 type and say so at the start of the description.
- An element whose technology or \`$sprite\` names a catalog service is drawn as that service, with
  its icon, keeping its name, technology and description: \`"AWS Lambda"\`, \`"Amazon RDS"\`,
  \`"Google Pub/Sub"\`, \`"Azure Functions"\`, \`"Apache Kafka"\`, or a list such as
  \`"Go, Amazon ECS"\`. GCP, Azure and Kubernetes services need their vendor in the text. Names
  must match a service exactly; \`"Go"\` or \`"React"\` stay C4. Each match is reported as
  \`MMD_C4_CATALOG_SERVICE\` (information). A person is never a service.
- \`Boundary(alias, label, type)\` with type \`bounded context\`, \`quantum\`, \`system\` or
  \`network\` draws that kind of boundary, with its outline and a legend entry; another word stays
  in the description. \`System_Boundary\` and \`Enterprise_Boundary\` are systems.
- \`Boundary(alias, "Sales", "domain")\` names a DDD domain and draws **no panel**: the contexts
  inside it carry the domain (same colour, one legend entry) and sit at the top level, so the layout
  stays flat. A plain \`Boundary\` with no type is still a panel that groups.
- In \`C4Dynamic\`, the relationships in statement order also become one flow (named by \`title\`).

## erDiagram

\`\`\`mermaid
erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER {
    uuid id PK
    uuid customer_id FK "who ordered"
    decimal? discount
  }
\`\`\`

- Attributes are \`type name [PK|FK|UK] ["comment"]\`; a \`?\` after the type marks the column nullable.
- Relationships (symbols or words such as \`only one to zero or more\`) are written into both tables'
  descriptions, with their cardinality: Structura draws no edge out of a table.

## stateDiagram

\`\`\`mermaid
stateDiagram-v2
  [*] --> Created
  Created --> Paid : payment approved
  state Paid {
    [*] --> Picking
    Picking --> Shipped
    Shipped --> [*]
  }
  state check <<choice>>
  Paid --> check
  check --> [*]
\`\`\`

- A state is a rounded step; \`state "Long name" as id\` names it, and \`id : text\` lines become its
  description.
- \`state id { ... }\` is a composite state: a panel holding its states, with its own \`[*]\` start and end.
  \`[*] --> X\` is a start, \`X --> [*]\` an end.
- \`<<choice>>\` is a decision (diamond); \`<<fork>>\` and \`<<join>>\` are a junction.
- Notes, \`direction\`, styling and the \`--\` that splits concurrent regions are ignored; the regions
  merge into one (\`MMD_STATE_CONCURRENCY_IGNORED\`), so draw each as its own composite state.

## classDiagram

\`\`\`mermaid
classDiagram
  class Order {
    +String id
    +total() Money
  }
  class Payment {
    <<interface>>
    +charge() bool
  }
  Order "1" --> "many" Item : contains
  Card ..|> Payment
  Order ..> Payment
\`\`\`

- A class is a container whose description lists its members (\`+int x\`, \`+save() bool\`) and whose
  technology is its stereotype (\`<<interface>>\`, \`<<abstract>>\`, \`<<enumeration>>\`; \`class\` by default).
  Members written as \`Name : +int x\` and a class named only by a relationship are read too.
- Every relationship is a connection from the class that holds, extends, implements or depends on
  to the other: \`A <|-- B\` is B → A "extends", \`..|>\` "implements", \`*--\` "composes",
  \`o--\` "aggregates", \`..>\` "depends on", \`-->\` and \`--\` plain. The label written after \`:\`
  and the cardinalities are added to it. Two relations between the same pair become one connection.
- \`namespace N { ... }\` is a panel. Notes, styling, \`click\` and \`link\` are ignored.

## block-beta

\`\`\`mermaid
block-beta
  columns 3
  api["API"] svc["Service"]:2
  block:data:3
    db[("Database")] cache["Cache"]
  end
  api --> svc
  svc -- "writes" --> db
\`\`\`

- Blocks are steps in the shape they are written in (\`["…"]\`, \`("…")\`, \`(["…"])\`, \`{"…"}\`,
  \`{{"…"}}\`, \`[("…")]\`, \`(("…"))\` as a pill); \`block:id ... end\` is a nested panel; \`a --> b\` and
  \`a -- "label" --> b\` are connections.
- \`columns N\`, \`:span\` and \`space\` are read and dropped: Structura arranges the diagram itself,
  so the cell grid is not kept. Draw the structure with nested blocks and arrows.

## Sequence

\`\`\`mermaid
sequenceDiagram
  participant User
  participant API
  User->>API: login(username, password)
  API-->>User: session token
\`\`\`

## Export

Serializing a diagram writes Markdown with one \`sequenceDiagram\` block per recorded flow, under
a \`## <flow name>\` heading — the same text as the Mermaid export.

## Problems

Validation returns problems with a stable code (\`MMD_*\`), a line when known, and a hint. Fix the
errors and validate again; warnings describe what was ignored.

## Limits

- Only the headers above are read; \`pie\`, \`gantt\`, \`mindmap\` and the rest are refused
  (\`MMD_UNKNOWN_HEADER\`).
- A \`flowchart\` needs an explicit direction for the Flows import (\`flowchart LR\`); \`graph\` is read
  only by the guided journey paste.
- Styling never carries over; Structura draws with its own theme and layout.
- Through the canvas paste, the Import modal and \`importText\`, journeys and swimlanes are not
  drawn (paste them on a guided journey, or render them with \`kind: "guided"\`), and the diagram keeps its own reading
  direction (a \`TD\` header does not turn the diagram); dotted and thick edges become plain
  connections with their label.
`;
