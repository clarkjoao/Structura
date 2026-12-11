# ShopFlow — e-commerce reference architecture

The demo workspace seeds a fictional direct-to-consumer shop, **ShopFlow**, as four linked views.
It lives in `src/fixtures/seeds/shopflow/` (builders in TypeScript, the persisted `Diagram` model);
`json/*.json` holds the same views exported in Structura's native JSON, importable from the app.
After changing a builder, regenerate boxes, corridors and the JSON with
`npx vitest run src/fixtures/seeds/shopflow/generate-layouts.test.ts`.

| View | Diagram | Shows |
| --- | --- | --- |
| C4 context | `d-sf-context` | ShopFlow, customers, administrators, payment / shipping / email providers; the overview purchase flow |
| C4 container | `d-sf-container` | Apps, one service per domain with the data it owns, event backbone; the post-order async flow |
| C4 component | `d-sf-component` | Checkout and Order internals; **the checkout flow with its failure paths** |
| AWS deployment | `d-sf-deployment` | Account, edge, region, VPC tiers, two AZs, managed services |

Drill-down: context system → containers → Checkout / Order → components; Backend API → deployment.

## Decisions

- **Domain services, few of them.** Catalog, Cart, Checkout, Order and Inventory each own their data
  (a domain panel is a deployable plus its store). Pricing, the auth guard and the order lifecycle stay
  inside their service: splitting them adds hops without independent scaling.
- **Checkout is a saga, not a chain of HTTP calls.** Validate and price → reserve stock (15 min expiry)
  → create the payment intent → return `202` → the payment result arrives asynchronously → create the
  order → publish `OrderPlaced`. Failures run a compensation handler (release stock, void authorization).
- **Idempotency at three levels.** Client `Idempotency-Key` on `POST /checkout`; the provider key
  (`checkoutId`) on the payment, so a timeout retry cannot charge twice; `checkoutId` on order
  creation. Duplicate webhooks are dropped by provider event id.
- **Transactional outbox.** The order and its outbox row commit together; a relay publishes to
  EventBridge at least once. Fulfilment and notification consume through their own SQS queues with
  retries and a DLQ, so a failing email never affects an order.
- **Consistency split.** Orders and inventory are strongly consistent (Aurora, row locks). Everything
  between domains is eventually consistent.
- **Data stores by access pattern.** Aurora PostgreSQL (one cluster, schema per domain, split later if
  needed) for orders, stock and catalog; DynamoDB on-demand for carts, saga state and idempotency keys;
  ElastiCache for hot catalog pages; OpenSearch for faceted search; S3 + CloudFront for static and media.
- **Security.** WAF on the CDN; only the ALB faces the internet; data subnets have no internet route;
  the NAT gateway is the only egress (payment, shipping); card data stays with the provider; secrets in
  Secrets Manager, keys in KMS, one least-privilege IAM role per service, CloudTrail on the account.
- **Observability.** Structured logs and metrics in CloudWatch, X-Ray traces across the checkout,
  alarms on DLQ depth and p99 latency.
- **Left out on purpose.** SNS (EventBridge + SQS already cover fan-out and nothing needs a topic),
  a service mesh, one database per service, a separate search or pricing service.

## What Structura could not say natively

- No AWS Account or Region panel kind: both are plain panels (account uses the `system` boundary).
- No data-store or queue shape in the C4 family: stores and messaging are AWS catalog cards beside
  C4 containers.
- Availability zones inside a subnet tier: panels nest, but one workload spanning two AZs is drawn
  once, with the spread stated in its description.
