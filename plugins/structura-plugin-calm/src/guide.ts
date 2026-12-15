/**
 * The CALM language's guide for agents (plugin API 1.23). English, Markdown. It describes what
 * this plugin reads and writes, not the whole CALM specification.
 */
export const CALM_GUIDE = `# CALM in Structura

CALM (Common Architecture Language Model, FINOS) describes an architecture as JSON: nodes,
the relationships between them, and flows over those relationships. Structura draws it as a
diagram and writes a diagram back as CALM. The schema is optional; if you write it, use
\`"$schema": "https://calm.finos.org/release/1.3/meta/calm.json"\`.

## Shape

\`\`\`json
{
  "nodes": [
    { "unique-id": "customer", "node-type": "actor", "name": "Customer", "description": "Places orders" },
    { "unique-id": "shop", "node-type": "service", "name": "Shop API", "description": "Takes orders" },
    { "unique-id": "orders-db", "node-type": "database", "name": "Orders DB", "description": "Stores orders" },
    { "unique-id": "cloud", "node-type": "system", "name": "Cloud", "description": "Where it runs" }
  ],
  "relationships": [
    {
      "unique-id": "customer-uses-shop",
      "description": "Orders through the API",
      "relationship-type": { "interacts": { "actor": "customer", "nodes": ["shop"] } }
    },
    {
      "unique-id": "shop-orders-db",
      "description": "Reads and writes orders",
      "protocol": "JDBC",
      "relationship-type": {
        "connects": { "source": { "node": "shop" }, "destination": { "node": "orders-db" } }
      }
    },
    {
      "unique-id": "cloud-composed-of",
      "description": "The cloud holds the service and its database",
      "relationship-type": { "composed-of": { "container": "cloud", "nodes": ["shop", "orders-db"] } }
    }
  ],
  "flows": [
    {
      "unique-id": "place-order",
      "name": "Place an order",
      "description": "From the customer to the stored order",
      "transitions": [
        { "relationship-unique-id": "customer-uses-shop", "sequence-number": 1, "description": "Customer sends the order" },
        { "relationship-unique-id": "shop-orders-db", "sequence-number": 2, "description": "The order is stored" }
      ]
    }
  ]
}
\`\`\`

## What each part becomes

| CALM | In Structura |
| --- | --- |
| \`node-type\` \`actor\` | a person |
| \`system\`, \`ecosystem\` | a system (a system boundary when it holds other nodes) |
| \`service\` | a container |
| \`webclient\`, \`ldap\`, \`network\` | a container whose technology says so (a network boundary when it holds nodes) |
| \`database\` | a database cylinder |
| \`data-asset\` | a document |
| any other \`node-type\` | a container naming that type |
| \`connects\` (\`source.node\` → \`destination.node\`) | a connection; \`protocol\` is its technology, \`description\` its label |
| \`interacts\` (\`actor\` → \`nodes\`) | a connection from the actor to each node |
| \`deployed-in\`, \`composed-of\` (\`container\`, \`nodes\`) | the nodes sit inside the container, drawn as a panel |
| a flow's \`transitions\` | one recorded flow: a step per transition, in \`sequence-number\` order, over the relationship's connection (\`direction: "destination-to-source"\` is a response) |

## Rules that matter

- Every node needs \`unique-id\`, \`node-type\`, \`name\` and \`description\`. \`unique-id\` is unique across
  nodes, relationships and flows.
- A relationship names nodes that exist. Declare the node before relying on it.
- A node is in one container. A container does not sit inside what it holds.
- A transition names a \`connects\` or \`interacts\` relationship; containment and \`options\` are not steps.
- \`protocol\` is one of HTTP, HTTPS, FTP, SFTP, JDBC, WebSocket, SocketIO, LDAP, AMQP, TLS, mTLS, TCP;
  another value is kept as the technology and reported.

## Not drawn

Controls, interfaces, metadata, ADR links and \`options\` decisions are read and left out; one
warning says so. Writing a diagram back as CALM does not invent them either.

## Problems

Validation returns problems with a stable code (\`CALM_*\`), a line when known and a hint. Fix the
errors and validate again; warnings and infos describe what was kept differently or left out.
`;
