# Spec Delta

## ADDED Requirements

### Requirement: Languages map elements onto the catalog when a name says so

The Mermaid language SHALL map a C4 element whose `$sprite` or technology names a catalog service
(AWS, GCP, Azure, Kubernetes) onto that service, keeping its name, technology and description, and
SHALL report each mapping as a warning. It SHALL NOT map a `Person`, and SHALL NOT map on a
partial or fuzzy match.

#### Scenario: A container on AWS Lambda

- **WHEN** `C4Container\n  Container(api, "Orders API", "AWS Lambda", "Takes orders")` is imported
- **THEN** "Orders API" is an AWS Lambda catalog element with technology "AWS Lambda" and description "Takes orders"

#### Scenario: A framework stays C4

- **WHEN** `C4Container\n  Container(web, "Shop", "React")` is imported
- **THEN** "Shop" is a C4 container

### Requirement: Imports carry a boundary's meaning

The plugin import vocabulary SHALL accept `boundaryType` on panels (`quantum`, `bounded-context`,
`system`, `network`) and SHALL drop any other value without error. Mermaid SHALL set it from a C4
boundary's type argument or kind and from an `architecture-beta` group's icon.

#### Scenario: A bounded context in C4

- **WHEN** `C4Container\n  Boundary(orders, "Pedidos", "bounded context") {\n    Container(api, "Orders API")\n  }` is imported
- **THEN** the panel "Pedidos" has `boundaryType: "bounded-context"` and holds "Orders API"

#### Scenario: A quantum in architecture-beta

- **WHEN** `architecture-beta\n  group pay(quantum)[Pagamento]\n  service api(server)[Payment API] in pay` is imported
- **THEN** the panel "Pagamento" has `boundaryType: "quantum"`

### Requirement: Languages reference library icons by name

`icon:<name>` in an `architecture-beta` icon or a C4 `$sprite` SHALL resolve against the icon
library and set the element's custom icon; an unknown name SHALL be a warning
(`MMD_ICON_UNKNOWN`) and the element SHALL be drawn without it.

#### Scenario: An icon the agent added

- **GIVEN** the library holds an icon named "core-banking"
- **WHEN** `architecture-beta\n  service cb(icon:core-banking)[Core Banking]` is imported
- **THEN** "Core Banking" shows that icon
