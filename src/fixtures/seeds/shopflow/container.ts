import type { Diagram } from "@/features/diagram";
import { COLORS, aws, c4, diagram, edge, note, panel, SEED_TS } from "./helpers";
import { D_COMPONENT, D_CONTAINER, D_DEPLOYMENT } from "./ids";

const B = "sf-ct-boundary";
const EXP = "sf-ct-p-edge";
const CAT = "sf-ct-p-catalog";
const CART = "sf-ct-p-cart";
const CHK = "sf-ct-p-checkout";
const ORD = "sf-ct-p-orders";
const INV = "sf-ct-p-inventory";
const PLAT = "sf-ct-p-platform";

/**
 * C4 L2 — the deployables and data stores of ShopFlow.
 *
 * Reading guide: C4 containers are applications and services, AWS cards are the stores and the
 * messaging infrastructure, and each domain panel is an independently deployable unit that owns
 * its data (nobody else reads another domain's tables).
 */
export function buildContainerDiagram(): Diagram {
  return diagram({
    id: D_CONTAINER,
    name: "ShopFlow — Containers",
    description:
      "C4 level 2: storefront and admin apps, the Backend API, one service per commerce domain with the data it owns, and the event backbone that ties them together.",
    level: "container",
    createdAt: SEED_TS.container,
    components: [
      c4("person", "sf-ct-customer", "Customer", "Shops on the storefront; may stay anonymous until checkout.", null),
      c4("person", "sf-ct-admin", "Administrator", "Operates the catalog, stock and orders from the admin portal.", null),
      c4("system", "sf-ct-payment", "Payment Provider", "External PSP: authorizes payments, reports results by signed webhook.", null, { tags: ["external"] }),
      c4("system", "sf-ct-shipping", "Shipping Provider", "External carrier aggregator: shipments, labels, tracking webhooks.", null, { tags: ["external"] }),
      c4("system", "sf-ct-email", "Email Provider", "External transactional email service.", null, { tags: ["external"] }),

      panel(B, "ShopFlow", "System boundary: everything ShopFlow builds and operates.", null, { panelColor: COLORS.wrapper, boundaryType: "system" }),

      // Experience and edge
      panel(EXP, "Experience & Edge", "What users touch, and the single entry point to the backend.", B, { panelColor: COLORS.edge }),
      c4("container", "sf-ct-storefront", "Storefront", "Public shop: catalog, search, cart and checkout pages. Static build served from the CDN; anonymous browsing needs no backend session.", EXP, { technology: "React SPA, S3 + CloudFront" }),
      c4("container", "sf-ct-adminportal", "Admin Portal", "Back-office UI for products, stock and orders. Staff only, behind SSO and MFA.", EXP, { technology: "React SPA, S3 + CloudFront" }),
      c4("container", "sf-ct-api", "Backend API", "Single entry point (BFF): verifies the JWT, applies rate limits and routes to the domain services. No business rules here.", EXP, { technology: "Node.js / NestJS, ECS Fargate", linkedDiagramId: D_DEPLOYMENT }),
      c4("container", "sf-ct-auth", "Authentication", "Customer and staff identities: sign-up, sign-in (OIDC), MFA for staff, token issuing.", EXP, { technology: "Amazon Cognito (OIDC)" }),

      // Catalog domain
      panel(CAT, "Catalog domain", "Owns products, prices, categories and media. Read-heavy: scales on its own and sits behind a cache.", B, { panelColor: COLORS.catalog, boundaryType: "quantum" }),
      c4("container", "sf-ct-catalog", "Catalog Service", "Product CRUD, price lists, faceted search and filtering. Writes go to the database, reads hit the cache and the search index.", CAT, { technology: "Node.js, ECS Fargate" }),
      aws("aws-database", "aurora", "sf-ct-catalog-db", "Catalog DB", "Source of truth for products and prices (schema `catalog`).", CAT, "Aurora PostgreSQL"),
      aws("aws-database", "elasticache", "sf-ct-cache", "Catalog cache", "Hot product pages and listings; TTL plus invalidation on ProductChanged.", CAT, "ElastiCache Redis"),
      aws("aws-analytics", "opensearch", "sf-ct-search", "Search index", "Full-text and faceted search read model, rebuilt from the Catalog DB.", CAT, "OpenSearch"),
      aws("aws-storage", "s3", "sf-ct-media", "Media bucket", "Product images and static assets, served through the CDN.", CAT, "S3"),

      // Cart domain
      panel(CART, "Cart domain", "Owns the shopping cart: high write rate, short lived, no relational needs.", B, { panelColor: COLORS.cart, boundaryType: "quantum" }),
      c4("container", "sf-ct-cart", "Cart Service", "Add, update and remove lines; merges the anonymous cart on sign-in; exposes a priced snapshot to checkout.", CART, { technology: "Node.js, ECS Fargate" }),
      aws("aws-database", "dynamodb", "sf-ct-cart-store", "Cart store", "One item per cart, expires by TTL after 30 days of inactivity.", CART, "DynamoDB"),

      // Checkout domain
      panel(CHK, "Checkout domain", "Orchestrates a purchase as a saga and owns its state and idempotency keys.", B, { panelColor: COLORS.checkout, boundaryType: "quantum" }),
      c4("container", "sf-ct-checkout", "Checkout Service", "Validates and prices the cart, reserves stock, requests payment, creates the order and compensates on failure. Every step is idempotent.", CHK, { technology: "Node.js, ECS Fargate", linkedDiagramId: D_COMPONENT }),
      aws("aws-database", "dynamodb", "sf-ct-checkout-store", "Checkout store", "Checkout sessions, saga state and idempotency keys (conditional writes, TTL 24h).", CHK, "DynamoDB"),

      // Orders domain
      panel(ORD, "Order domain", "Owns orders and their lifecycle: the audit trail of what was sold.", B, { panelColor: COLORS.orders, boundaryType: "quantum" }),
      c4("container", "sf-ct-orders", "Order Service", "Creates orders, runs the status lifecycle (PLACED → PAID → SHIPPED → DELIVERED / CANCELLED) and publishes order events through a transactional outbox.", ORD, { technology: "Node.js, ECS Fargate", linkedDiagramId: D_COMPONENT }),
      aws("aws-database", "aurora", "sf-ct-orders-db", "Orders DB", "Orders, lines, status history and the outbox table (schema `orders`). Strong consistency.", ORD, "Aurora PostgreSQL"),

      // Inventory domain
      panel(INV, "Inventory domain", "Owns stock levels and reservations; the only writer of availability.", B, { panelColor: COLORS.inventory, boundaryType: "quantum" }),
      c4("container", "sf-ct-inventory", "Inventory Service", "Stock levels, time-boxed reservations (15 min) and release on expiry, cancellation or payment failure.", INV, { technology: "Node.js, ECS Fargate" }),
      aws("aws-database", "aurora", "sf-ct-inventory-db", "Inventory DB", "Stock and reservations (schema `inventory`); row-level locking prevents overselling.", INV, "Aurora PostgreSQL"),

      // Platform and integration
      panel(PLAT, "Platform & Integration", "The event backbone and the adapters to external providers.", B, { panelColor: COLORS.platform }),
      aws("aws-integration", "eventbridge", "sf-ct-bus", "Domain event bus", "Routes OrderPlaced, PaymentConfirmed, ProductChanged… to subscribers by rule; archives events for replay.", PLAT, "EventBridge"),
      aws("aws-integration", "sqs", "sf-ct-q-payment", "Payment events queue", "Buffers payment results for Checkout; retries, then dead-letter queue.", PLAT, "SQS + DLQ"),
      aws("aws-integration", "sqs", "sf-ct-q-fulfil", "Fulfilment queue", "Buffers OrderPlaced for shipping; retries, then dead-letter queue.", PLAT, "SQS + DLQ"),
      aws("aws-integration", "sqs", "sf-ct-q-notify", "Notification queue", "Buffers order events for email; retries, then dead-letter queue.", PLAT, "SQS + DLQ"),
      c4("container", "sf-ct-webhook", "Webhook Handler", "Receives signed provider webhooks, verifies the signature, deduplicates by provider event id and publishes a domain event. Does nothing else.", PLAT, { technology: "AWS Lambda behind API Gateway" }),
      c4("container", "sf-ct-fulfil", "Fulfilment Worker", "Creates the shipment for each placed order and moves the order along as tracking updates arrive.", PLAT, { technology: "Node.js, ECS Fargate" }),
      c4("container", "sf-ct-notify", "Notification Worker", "Renders and sends order confirmation and shipping emails. Failures retry without touching the order.", PLAT, { technology: "AWS Lambda" }),

      note(
        "sf-ct-note",
        "Why these boundaries",
        "## Domains\nEach domain panel is one deployable plus the data only it writes. Cross-domain access is by API or event, never by table.\n\n## Why not more services\nPricing, auth guard and the order lifecycle stay inside their domain: splitting them would add network hops without independent scaling or ownership.\n\n## Consistency\nOrders and stock are strongly consistent (Aurora). Everything between domains is eventually consistent and idempotent.",
      ),
    ],
    connections: [
      // People to apps
      edge("sf-ct-r1", "sf-ct-customer", "sf-ct-storefront", "Browses and buys", "HTTPS", "call"),
      edge("sf-ct-r2", "sf-ct-admin", "sf-ct-adminportal", "Operates catalog, stock, orders", "HTTPS", "call"),
      edge("sf-ct-r3", "sf-ct-storefront", "sf-ct-api", "Calls the API", "HTTPS / JSON, JWT", "call"),
      edge("sf-ct-r4", "sf-ct-adminportal", "sf-ct-api", "Calls the API", "HTTPS / JSON, JWT", "call"),
      edge("sf-ct-r5", "sf-ct-storefront", "sf-ct-auth", "Signs in", "OIDC (PKCE)", "call"),
      edge("sf-ct-r6", "sf-ct-adminportal", "sf-ct-auth", "Signs in (MFA)", "OIDC (PKCE)", "call"),
      edge("sf-ct-r7", "sf-ct-api", "sf-ct-auth", "Validates tokens", "JWKS", "dependency"),

      // API to domains
      edge("sf-ct-r8", "sf-ct-api", "sf-ct-catalog", "Products, search", "REST", "call"),
      edge("sf-ct-r9", "sf-ct-api", "sf-ct-cart", "Cart operations", "REST", "call"),
      edge("sf-ct-r10", "sf-ct-api", "sf-ct-checkout", "Start checkout", "REST, Idempotency-Key", "call"),
      edge("sf-ct-r11", "sf-ct-api", "sf-ct-orders", "Order history, tracking", "REST", "call"),
      edge("sf-ct-r12", "sf-ct-api", "sf-ct-inventory", "Stock adjustments (admin)", "REST", "call"),

      // Catalog
      edge("sf-ct-r13", "sf-ct-catalog", "sf-ct-catalog-db", "Reads and writes products", "SQL", "data-flow"),
      edge("sf-ct-r14", "sf-ct-catalog", "sf-ct-cache", "Caches hot pages", "Redis", "data-flow"),
      edge("sf-ct-r15", "sf-ct-catalog", "sf-ct-search", "Indexes and queries", "HTTPS", "data-flow"),
      edge("sf-ct-r16", "sf-ct-catalog", "sf-ct-media", "Issues upload URLs", "S3 pre-signed URL", "data-flow"),
      edge("sf-ct-r17", "sf-ct-catalog", "sf-ct-bus", "ProductChanged", "EventBridge", "event"),

      // Cart
      edge("sf-ct-r18", "sf-ct-cart", "sf-ct-cart-store", "Reads and writes carts", "DynamoDB", "data-flow"),

      // Checkout saga
      edge("sf-ct-r19", "sf-ct-checkout", "sf-ct-cart", "Reads priced cart snapshot", "REST", "call"),
      edge("sf-ct-r20", "sf-ct-checkout", "sf-ct-inventory", "Reserves and releases stock", "REST, idempotent", "call"),
      edge("sf-ct-r21", "sf-ct-checkout", "sf-ct-payment", "Creates payment intent", "HTTPS, idempotency key, timeout + retry", "call"),
      edge("sf-ct-r22", "sf-ct-checkout", "sf-ct-orders", "Creates the order once paid", "REST, idempotent by checkoutId", "call"),
      edge("sf-ct-r23", "sf-ct-checkout", "sf-ct-checkout-store", "Saga state, idempotency keys", "DynamoDB", "data-flow"),
      edge("sf-ct-r24", "sf-ct-q-payment", "sf-ct-checkout", "PaymentConfirmed / Failed", "SQS poll", "async-message"),

      // Orders and inventory
      edge("sf-ct-r25", "sf-ct-orders", "sf-ct-orders-db", "Orders + outbox, one transaction", "SQL", "data-flow"),
      edge("sf-ct-r26", "sf-ct-orders", "sf-ct-bus", "OrderPlaced, OrderStatusChanged", "EventBridge (outbox relay)", "event"),
      edge("sf-ct-r27", "sf-ct-inventory", "sf-ct-inventory-db", "Stock and reservations", "SQL", "data-flow"),
      edge("sf-ct-r28", "sf-ct-bus", "sf-ct-inventory", "OrderCancelled → release stock", "EventBridge rule", "event"),

      // Webhooks
      edge("sf-ct-r29", "sf-ct-payment", "sf-ct-webhook", "Payment result", "Signed webhook", "event"),
      edge("sf-ct-r30", "sf-ct-shipping", "sf-ct-webhook", "Tracking update", "Signed webhook", "event"),
      edge("sf-ct-r31", "sf-ct-webhook", "sf-ct-bus", "PaymentConfirmed, ShipmentUpdated (deduplicated)", "EventBridge", "event"),

      // Routing and workers
      edge("sf-ct-r32", "sf-ct-bus", "sf-ct-q-payment", "Payment events rule", "EventBridge rule", "event"),
      edge("sf-ct-r33", "sf-ct-bus", "sf-ct-q-fulfil", "OrderPlaced rule", "EventBridge rule", "event"),
      edge("sf-ct-r34", "sf-ct-bus", "sf-ct-q-notify", "Order events rule", "EventBridge rule", "event"),
      edge("sf-ct-r35", "sf-ct-q-fulfil", "sf-ct-fulfil", "Consumes OrderPlaced", "SQS poll", "async-message"),
      edge("sf-ct-r36", "sf-ct-fulfil", "sf-ct-shipping", "Creates shipment", "HTTPS / REST", "call"),
      edge("sf-ct-r37", "sf-ct-fulfil", "sf-ct-orders", "Updates order status", "REST", "call"),
      edge("sf-ct-r38", "sf-ct-q-notify", "sf-ct-notify", "Consumes order events", "SQS event source", "async-message"),
      edge("sf-ct-r39", "sf-ct-notify", "sf-ct-email", "Sends transactional email", "HTTPS / REST", "call"),
    ],
    flows: [
      {
        id: "flow-sf-ct-after-order",
        name: "Order placed — fulfilment and notification",
        diagramId: D_CONTAINER,
        description:
          "What happens after the customer already has an answer: the outbox relay publishes OrderPlaced, and shipping and email run in parallel with their own retries.",
        tags: ["async", "eventual-consistency"],
        mermaid: "sequenceDiagram",
        entryStepId: "ct-a1",
        steps: {
          "ct-a1": {
            id: "ct-a1",
            type: "action",
            componentId: "sf-ct-orders",
            connectionId: "sf-ct-r26",
            title: "Outbox relay publishes OrderPlaced",
            description: "Reads unpublished outbox rows and puts them on the bus; at-least-once.",
            isAsync: true,
            payload: '{ "type": "OrderPlaced", "orderId": "o_7731", "eventId": "e_91a" }',
            payloadDirection: "request",
            context: { sets: { orderId: "o_7731" } },
            next: "ct-a-par",
          },
          "ct-a-par": {
            id: "ct-a-par",
            type: "condition",
            componentId: "sf-ct-bus",
            conditionKind: "par",
            conditionLabel: "Rules fan out independently",
            branches: [
              { label: "Fulfilment", nextId: "ct-a-f1" },
              { label: "Notification", nextId: "ct-a-n1" },
            ],
          },
          "ct-a-f1": {
            id: "ct-a-f1",
            type: "action",
            componentId: "sf-ct-bus",
            connectionId: "sf-ct-r33",
            title: "Route to the fulfilment queue",
            isAsync: true,
            next: "ct-a-f1b",
          },
          "ct-a-f1b": {
            id: "ct-a-f1b",
            type: "action",
            componentId: "sf-ct-q-fulfil",
            connectionId: "sf-ct-r35",
            title: "Worker consumes OrderPlaced",
            isAsync: true,
            next: "ct-a-f2",
          },
          "ct-a-f2": {
            id: "ct-a-f2",
            type: "action",
            componentId: "sf-ct-fulfil",
            connectionId: "sf-ct-r36",
            title: "Create the shipment",
            description: "Idempotent by order id, so a redelivered message creates nothing new.",
            payloadDirection: "request",
            payload: '{ "orderId": "o_7731", "address": "…" }',
            context: { reads: ["orderId"] },
            next: "ct-a-f3",
          },
          "ct-a-f3": {
            id: "ct-a-f3",
            type: "action",
            componentId: "sf-ct-shipping",
            connectionId: "sf-ct-r36",
            title: "Shipment accepted",
            payloadDirection: "response",
            payload: '{ "trackingCode": "TRK123456" }',
            context: { sets: { trackingCode: "TRK123456" } },
            next: "ct-a-f4",
          },
          "ct-a-f4": {
            id: "ct-a-f4",
            type: "action",
            componentId: "sf-ct-fulfil",
            connectionId: "sf-ct-r37",
            title: "Order moves to SHIPPING",
            context: { reads: ["trackingCode"] },
          },
          "ct-a-n1": {
            id: "ct-a-n1",
            type: "action",
            componentId: "sf-ct-bus",
            connectionId: "sf-ct-r34",
            title: "Route to the notification queue",
            isAsync: true,
            next: "ct-a-n1b",
          },
          "ct-a-n1b": {
            id: "ct-a-n1b",
            type: "action",
            componentId: "sf-ct-q-notify",
            connectionId: "sf-ct-r38",
            title: "Worker consumes the order event",
            isAsync: true,
            next: "ct-a-loop",
          },
          "ct-a-loop": {
            id: "ct-a-loop",
            type: "condition",
            componentId: "sf-ct-notify",
            conditionKind: "loop",
            conditionLabel: "Retry up to 5 times, with backoff",
            branches: [{ label: "Attempt", nextId: "ct-a-n2" }],
          },
          "ct-a-n2": {
            id: "ct-a-n2",
            type: "action",
            componentId: "sf-ct-notify",
            connectionId: "sf-ct-r39",
            title: "Send the confirmation email",
            duration: "~300ms",
            payloadDirection: "request",
            payload: '{ "template": "order-confirmed", "orderId": "o_7731" }',
            next: "ct-a-alt",
          },
          "ct-a-alt": {
            id: "ct-a-alt",
            type: "condition",
            componentId: "sf-ct-email",
            conditionKind: "alt",
            conditionLabel: "Provider answered?",
            branches: [
              { label: "Accepted", nextId: "ct-a-n3" },
              { label: "Timeout or 5xx — message returns to the queue, then the DLQ", nextId: "ct-a-n4" },
            ],
          },
          "ct-a-n3": {
            id: "ct-a-n3",
            type: "action",
            componentId: "sf-ct-email",
            connectionId: "sf-ct-r39",
            title: "Email accepted",
            payloadDirection: "response",
          },
          "ct-a-n4": {
            id: "ct-a-n4",
            type: "action",
            componentId: "sf-ct-q-notify",
            title: "Retry later; DLQ alarm after the last attempt",
            description: "The order is untouched: only the notification is late.",
          },
        },
      },
    ],
  });
}
