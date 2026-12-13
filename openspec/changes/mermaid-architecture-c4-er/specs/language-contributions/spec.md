# Spec Delta

## ADDED Requirements

### Requirement: Mermaid reads architecture-beta, C4 and erDiagram

The Mermaid language SHALL recognise `architecture-beta`, `C4Context`, `C4Container`,
`C4Component`, `C4Dynamic`, `C4Deployment` and `erDiagram`; SHALL report the lines it cannot read
as problems with their line; and SHALL parse them into Structura elements: groups and boundaries
as nested panels, services as catalog services when their icon names one, C4 elements as their C4
types, entities as database tables with their columns, relationships between elements as connections,
and relationships between tables in the tables' descriptions.

#### Scenario: An AWS service by icon

- **WHEN** `architecture-beta\n  group vpc(cloud)[VPC]\n  service fn(logos:aws-lambda)[Handler] in vpc` is imported
- **THEN** a panel "VPC" holds an AWS Lambda catalog element named "Handler"

#### Scenario: A C4 container with its technology

- **WHEN** `C4Container\n  Container(api, "API", "Go", "Serves orders")\n  Rel(api, db, "reads", "SQL")\n  ContainerDb(db, "Orders", "PostgreSQL")` is imported
- **THEN** two containers exist, "API" with technology "Go", and a connection "reads" with technology "SQL"

#### Scenario: An entity with keys

- **WHEN** `erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER {\n    string id PK\n    string customerId FK\n  }` is imported
- **THEN** a table ORDER has a primary-key column id and a foreign-key column customerId, and the
  descriptions of CUSTOMER and ORDER both name the relationship "places" with its cardinality, since
  the canvas draws no edge out of a table

### Requirement: Plugins import tables and connection technology (API 1.26.0)

A `PluginComponentInput` of type `db-table` SHALL be created as a table with its `columns`, and a
`PluginConnectionInput.technology` SHALL be written to the connection. The change SHALL be additive.
