import type { Diagram } from "@/features/diagram";
import { PanelKind } from "@/features/diagram/enums";
import { COLORS, aws, c4, diagram, edge, note, panel, SEED_TS } from "./helpers";
import { D_DEPLOYMENT } from "./ids";

const ACCT = "sf-dp-account";
const REGION = "sf-dp-region";
const VPC = "sf-dp-vpc";
const PUB = "sf-dp-public";
const APP = "sf-dp-app";
const ECS = "sf-dp-ecs";
const DATA = "sf-dp-data";
const AZA = "sf-dp-az-a";
const AZB = "sf-dp-az-b";
const OBS = "sf-dp-obs";

/** AWS deployment of ShopFlow: account, edge, region, VPC tiers and the managed services around it. */
export function buildDeploymentDiagram(): Diagram {
  const fargate = (id: string, name: string, description: string) =>
    aws("aws-compute", "fargate", id, name, description, ECS, "ECS Fargate service");

  return diagram({
    id: D_DEPLOYMENT,
    name: "ShopFlow — AWS Deployment",
    description:
      "Production on AWS: global edge, one region, a VPC with public, application and data tiers across two availability zones, and the managed messaging, identity and observability services around it.",
    level: "deployment",
    createdAt: SEED_TS.deployment,
    components: [
      // Outside the account
      c4("person", "sf-dp-users", "Customers and staff", "Browsers and mobile browsers.", null),
      c4("system", "sf-dp-payment", "Payment Provider", "External PSP. Reached only through the NAT gateway; calls back through API Gateway.", null, { tags: ["external"] }),
      c4("system", "sf-dp-shipping", "Shipping Provider", "External carrier aggregator.", null, { tags: ["external"] }),
      c4("system", "sf-dp-email", "Email Provider", "External transactional email service.", null, { tags: ["external"] }),

      // Account
      panel(ACCT, "AWS Account — shopflow-prod", "Production account: separate from staging, with its own IAM boundary and CloudTrail trail.", null, { panelColor: COLORS.wrapper, boundaryType: "system" }),
      aws("aws-networking", "route53", "sf-dp-r53", "Route 53", "DNS for shop.shopflow.example with health-checked alias records.", ACCT),
      aws("aws-networking", "cloudfront", "sf-dp-cdn", "CloudFront", "Serves the SPAs and media from the edge and fronts /api/*; absorbs Black Friday read traffic.", ACCT),
      aws("aws-security", "waf", "sf-dp-waf", "AWS WAF", "Managed rule groups, rate-based rules and bot control, attached to the distribution.", ACCT),

      // Region
      panel(REGION, "Region us-east-1", "All workloads and data live in one region, spread over two availability zones.", ACCT, { panelColor: COLORS.wrapper }),
      aws("aws-storage", "s3", "sf-dp-s3", "S3 — web and media", "Storefront and admin builds, product media. Private bucket, reachable only through CloudFront (origin access control).", REGION, "Versioned, SSE-KMS"),
      aws("aws-security", "cognito", "sf-dp-cognito", "Cognito", "Customer and staff user pools; MFA enforced for staff.", REGION, "OIDC"),
      aws("aws-networking", "api-gateway", "sf-dp-apigw", "API Gateway — webhooks", "Public endpoint for provider webhooks only, throttled and WAF-protected.", REGION, "HTTP API"),
      aws("aws-compute", "lambda", "sf-dp-lam-webhook", "Webhook Handler", "Verifies the provider signature, deduplicates by event id, publishes the domain event.", REGION, "Lambda"),
      aws("aws-compute", "lambda", "sf-dp-lam-notify", "Notification Worker", "Renders and sends transactional email from the queue.", REGION, "Lambda"),
      aws("aws-database", "dynamodb", "sf-dp-ddb", "DynamoDB", "Carts (TTL), checkout sessions, saga state and idempotency keys. On-demand capacity absorbs spikes without pre-scaling.", REGION, "On-demand, PITR"),
      aws("aws-integration", "eventbridge", "sf-dp-bus", "EventBridge bus", "Domain events with rule-based routing and a 30-day archive for replay.", REGION),
      aws("aws-integration", "sqs", "sf-dp-q-payment", "SQS payment-events", "Payment results for Checkout, with a dead-letter queue.", REGION, "Standard + DLQ"),
      aws("aws-integration", "sqs", "sf-dp-q-fulfil", "SQS fulfilment", "OrderPlaced for the Fulfilment Worker, with a dead-letter queue.", REGION, "Standard + DLQ"),
      aws("aws-integration", "sqs", "sf-dp-q-notify", "SQS notifications", "Order events for email, with a dead-letter queue.", REGION, "Standard + DLQ"),

      // Observability and security
      panel(OBS, "Observability & Security", "Cross-cutting services: where logs, metrics, traces, secrets and audit trails live.", REGION, { panelColor: COLORS.observability }),
      aws("aws-management", "cloudwatch", "sf-dp-cw", "CloudWatch", "Structured logs, metrics, alarms on DLQ depth and p99 latency; X-Ray traces correlate a checkout end to end.", OBS),
      aws("aws-management", "cloudtrail", "sf-dp-trail", "CloudTrail", "Audit trail of every AWS API call, delivered to CloudWatch Logs.", OBS),
      aws("aws-security", "secrets-manager", "sf-dp-secrets", "Secrets Manager", "Provider API keys and webhook signing secrets, rotated and injected into tasks at start.", OBS),
      aws("aws-security", "kms", "sf-dp-kms", "KMS", "Customer-managed keys for Aurora, DynamoDB, S3, SQS and secrets.", OBS),
      aws("aws-security", "iam", "sf-dp-iam", "IAM roles", "One task role per service, least privilege; no shared credentials.", OBS),

      // VPC
      panel(VPC, "VPC 10.0.0.0/16", "Network boundary: only the load balancer is reachable from the internet.", REGION, { panelColor: COLORS.wrapper, panelKind: PanelKind.Vpc }),
      panel(PUB, "Public subnets (2 AZs)", "Internet-facing entry and egress only.", VPC, { panelColor: COLORS.inventory, panelKind: PanelKind.PublicSubnet }),
      aws("aws-networking", "elb", "sf-dp-alb", "Application Load Balancer", "TLS termination, path routing to the Backend API; accepts only CloudFront traffic.", PUB, "Multi-AZ"),
      aws("aws-networking", "nat-gateway", "sf-dp-nat", "NAT gateways", "The only outbound path to the payment and shipping providers (one per AZ).", PUB),
      panel(APP, "Private app subnets (2 AZs)", "Application tier. Tasks are spread across both zones and scale on CPU and request count.", VPC, { panelColor: COLORS.orders, panelKind: PanelKind.PrivateSubnet }),
      panel(ECS, "ECS cluster — shopflow", "One Fargate service per domain, so Catalog can scale on reads while Checkout scales on purchases.", APP, { panelColor: COLORS.platform, panelKind: PanelKind.EcsCluster }),
      fargate("sf-dp-api", "Backend API", "BFF: JWT verification, rate limits, routing."),
      fargate("sf-dp-catalog", "Catalog Service", "Auto-scales on request count; the busiest service in a campaign."),
      fargate("sf-dp-cart", "Cart Service", "Stateless; cart state lives in DynamoDB."),
      fargate("sf-dp-checkout", "Checkout Service", "Saga orchestrator; also consumes the payment-events queue."),
      fargate("sf-dp-orders", "Order Service", "Orders and the outbox relay."),
      fargate("sf-dp-inventory", "Inventory Service", "Stock and reservations."),
      fargate("sf-dp-fulfil", "Fulfilment Worker", "Consumes the fulfilment queue; scales on queue depth."),
      aws("aws-networking", "privatelink", "sf-dp-vpce", "VPC endpoints", "Private path from the tasks to DynamoDB, EventBridge, SQS, S3 and Secrets Manager without crossing the NAT.", APP, "Gateway + interface"),
      panel(DATA, "Private data subnets (2 AZs)", "Data tier: no route to the internet, reachable only from the application tier.", VPC, { panelColor: COLORS.data, panelKind: PanelKind.PrivateSubnet }),
      aws("aws-analytics", "opensearch", "sf-dp-search", "OpenSearch", "Product search and facets (read model of the Catalog DB).", DATA, "3-node, 2 AZs"),
      panel(AZA, "Availability Zone a", "Primary data nodes.", DATA, { panelColor: COLORS.checkout, panelKind: PanelKind.AvailabilityZone }),
      aws("aws-database", "aurora", "sf-dp-aurora-w", "Aurora writer", "One cluster, three schemas (catalog, orders, inventory), each owned by its service.", AZA, "PostgreSQL"),
      aws("aws-database", "elasticache", "sf-dp-redis-p", "Redis primary", "Catalog page cache.", AZA, "ElastiCache"),
      panel(AZB, "Availability Zone b", "Replicas, promoted automatically on failure.", DATA, { panelColor: COLORS.catalog, panelKind: PanelKind.AvailabilityZone }),
      aws("aws-database", "aurora", "sf-dp-aurora-r", "Aurora reader", "Failover target and read capacity for reporting.", AZB, "PostgreSQL"),
      aws("aws-database", "elasticache", "sf-dp-redis-r", "Redis replica", "Failover target.", AZB, "ElastiCache"),

      note(
        "sf-dp-note",
        "Cost and resilience",
        "## Cost\nServerless where load is spiky (DynamoDB on-demand, Lambda, SQS), containers where it is steady. One Aurora cluster instead of one per domain; split it when a domain's load or compliance demands it.\n\n## Resilience\nEvery tier spans two zones. A zone loss costs capacity, not data: Aurora and Redis fail over, tasks are rescheduled.\n\n## Security\nCard data never enters the account. Data subnets have no internet route; secrets live in Secrets Manager; every API call is audited.",
      ),
    ],
    connections: [
      // Edge
      edge("sf-dp-r1", "sf-dp-users", "sf-dp-r53", "Resolves the shop domain", "DNS", "call"),
      edge("sf-dp-r2", "sf-dp-r53", "sf-dp-cdn", "Alias record", "DNS", "dependency"),
      edge("sf-dp-r3", "sf-dp-users", "sf-dp-cdn", "Requests pages and API", "HTTPS", "call"),
      edge("sf-dp-r4", "sf-dp-cdn", "sf-dp-waf", "Inspected by", "Web ACL", "dependency"),
      edge("sf-dp-r5", "sf-dp-cdn", "sf-dp-s3", "Static and media origin", "HTTPS, OAC", "call"),
      edge("sf-dp-r6", "sf-dp-cdn", "sf-dp-alb", "/api/* origin", "HTTPS", "call"),
      edge("sf-dp-r7", "sf-dp-users", "sf-dp-cognito", "Signs in", "OIDC", "call"),
      edge("sf-dp-r8", "sf-dp-alb", "sf-dp-api", "Forwards to target group", "HTTP", "call"),

      // Application tier
      edge("sf-dp-r9", "sf-dp-api", "sf-dp-catalog", "Products, search", "HTTP (Service Connect)", "call"),
      edge("sf-dp-r10", "sf-dp-api", "sf-dp-cart", "Cart", "HTTP (Service Connect)", "call"),
      edge("sf-dp-r11", "sf-dp-api", "sf-dp-checkout", "Checkout", "HTTP (Service Connect)", "call"),
      edge("sf-dp-r12", "sf-dp-api", "sf-dp-orders", "Orders", "HTTP (Service Connect)", "call"),
      edge("sf-dp-r13", "sf-dp-api", "sf-dp-inventory", "Stock (admin)", "HTTP (Service Connect)", "call"),

      // Data tier
      edge("sf-dp-r14", "sf-dp-catalog", "sf-dp-aurora-w", "schema catalog", "SQL / TLS", "data-flow"),
      edge("sf-dp-r15", "sf-dp-orders", "sf-dp-aurora-w", "schema orders", "SQL / TLS", "data-flow"),
      edge("sf-dp-r16", "sf-dp-inventory", "sf-dp-aurora-w", "schema inventory", "SQL / TLS", "data-flow"),
      edge("sf-dp-r17", "sf-dp-catalog", "sf-dp-redis-p", "Page cache", "Redis / TLS", "data-flow"),
      edge("sf-dp-r18", "sf-dp-catalog", "sf-dp-search", "Index and query", "HTTPS", "data-flow"),
      edge("sf-dp-r19", "sf-dp-aurora-w", "sf-dp-aurora-r", "Replication", "Aurora storage", "data-flow"),
      edge("sf-dp-r20", "sf-dp-redis-p", "sf-dp-redis-r", "Replication", "Redis", "data-flow"),

      // Managed services through the endpoints
      edge("sf-dp-r21", "sf-dp-cart", "sf-dp-vpce", "Carts", "via VPC endpoint", "data-flow"),
      edge("sf-dp-r22", "sf-dp-checkout", "sf-dp-vpce", "Saga state, payment events", "via VPC endpoint", "data-flow"),
      edge("sf-dp-r23", "sf-dp-orders", "sf-dp-vpce", "Outbox → events", "via VPC endpoint", "event"),
      edge("sf-dp-r24", "sf-dp-fulfil", "sf-dp-vpce", "Fulfilment queue", "via VPC endpoint", "async-message"),
      edge("sf-dp-r25", "sf-dp-vpce", "sf-dp-ddb", "DynamoDB", "Gateway endpoint", "data-flow"),
      edge("sf-dp-r26", "sf-dp-vpce", "sf-dp-bus", "PutEvents", "Interface endpoint", "event"),
      edge("sf-dp-r27", "sf-dp-vpce", "sf-dp-q-fulfil", "Polls", "Interface endpoint", "async-message"),
      edge("sf-dp-r28", "sf-dp-vpce", "sf-dp-q-payment", "Polls", "Interface endpoint", "async-message"),

      // Event routing
      edge("sf-dp-r29", "sf-dp-bus", "sf-dp-q-payment", "Payment events rule", "EventBridge rule", "event"),
      edge("sf-dp-r30", "sf-dp-bus", "sf-dp-q-fulfil", "OrderPlaced rule", "EventBridge rule", "event"),
      edge("sf-dp-r31", "sf-dp-bus", "sf-dp-q-notify", "Order events rule", "EventBridge rule", "event"),
      edge("sf-dp-r32", "sf-dp-q-notify", "sf-dp-lam-notify", "Event source mapping", "SQS → Lambda", "async-message"),
      edge("sf-dp-r33", "sf-dp-lam-notify", "sf-dp-email", "Sends email", "HTTPS", "call"),

      // Webhooks
      edge("sf-dp-r34", "sf-dp-payment", "sf-dp-apigw", "Payment webhook", "HTTPS, signed", "event"),
      edge("sf-dp-r35", "sf-dp-shipping", "sf-dp-apigw", "Tracking webhook", "HTTPS, signed", "event"),
      edge("sf-dp-r36", "sf-dp-apigw", "sf-dp-lam-webhook", "Invokes", "Lambda proxy", "call"),
      edge("sf-dp-r37", "sf-dp-lam-webhook", "sf-dp-bus", "PutEvents (deduplicated)", "EventBridge", "event"),

      // Outbound to providers
      edge("sf-dp-r38", "sf-dp-checkout", "sf-dp-nat", "Payment requests", "HTTPS", "call"),
      edge("sf-dp-r39", "sf-dp-fulfil", "sf-dp-nat", "Shipment requests", "HTTPS", "call"),
      edge("sf-dp-r40", "sf-dp-nat", "sf-dp-payment", "Egress", "HTTPS", "call"),
      edge("sf-dp-r41", "sf-dp-nat", "sf-dp-shipping", "Egress", "HTTPS", "call"),

      // Observability and security
      edge("sf-dp-r42", "sf-dp-api", "sf-dp-cw", "Logs, metrics, traces (all services)", "CloudWatch agent, X-Ray", "event"),
      edge("sf-dp-r43", "sf-dp-lam-webhook", "sf-dp-cw", "Logs, metrics", "CloudWatch", "event"),
      edge("sf-dp-r44", "sf-dp-trail", "sf-dp-cw", "API audit events", "CloudWatch Logs", "event"),
      edge("sf-dp-r45", "sf-dp-checkout", "sf-dp-secrets", "Provider API keys", "injected at task start", "dependency"),
      edge("sf-dp-r46", "sf-dp-secrets", "sf-dp-kms", "Encrypted with", "CMK", "dependency"),
      edge("sf-dp-r47", "sf-dp-aurora-w", "sf-dp-kms", "Encrypted at rest", "CMK", "dependency"),
      edge("sf-dp-r48", "sf-dp-checkout", "sf-dp-iam", "Assumes task role", "IAM", "dependency"),
    ],
    flows: [],
  });
}
