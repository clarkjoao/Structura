import { describe, expect, it } from "vitest";
import "@/infrastructure/i18n";
import { readC4 } from "./c4";

const at = { anchor: { x: 0, y: 0 } };

describe("C4 (ADR-0015)", () => {
  it("reads a container with its technology and a relationship (spec scenario)", () => {
    const { result, problems } = readC4(
      [
        "C4Container",
        '  Container(api, "API", "Go", "Serves orders")',
        '  Rel(api, db, "reads", "SQL")',
        '  ContainerDb(db, "Orders", "PostgreSQL")',
      ].join("\n"),
      at,
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.api).toMatchObject({
      type: "container",
      name: "API",
      technology: "Go",
      description: "Serves orders",
    });
    expect(byKey.db).toMatchObject({ type: "container", technology: "PostgreSQL" });
    expect(byKey.db.description).toMatch(/^\[/);
    expect(result.connections).toEqual([
      { key: "rel-1", source: "api", target: "db", label: "reads", technology: "SQL" },
    ]);
    expect(result.flows).toBeUndefined();
  });

  it("nests elements in boundaries and keeps person, system and external variants", () => {
    const { result, problems } = readC4(
      [
        "C4Context",
        "  title Banking",
        '  Person(customer, "Customer", "A bank customer", $tags="v1")',
        '  Enterprise_Boundary(b0, "Bank") {',
        '    System(core, "Core Banking")',
        '    System_Boundary(b1, "Internal") {',
        '      SystemDb_Ext(mainframe, "Mainframe")',
        "    }",
        "  }",
        '  Rel_Back(core, customer, "notifies")',
        '  UpdateElementStyle(customer, $fontColor="red")',
      ].join("\n"),
      at,
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.customer).toMatchObject({ type: "person", description: "A bank customer" });
    expect(byKey.b0).toMatchObject({ type: "panel", name: "Bank" });
    expect(byKey.core).toMatchObject({ type: "system", parentKey: "b0" });
    expect(byKey.b1).toMatchObject({ type: "panel", parentKey: "b0" });
    expect(byKey.mainframe).toMatchObject({ type: "system", parentKey: "b1" });
    // Rel_Back points the other way.
    expect(result.connections[0]).toMatchObject({ source: "customer", target: "core" });
  });

  it("turns a C4Dynamic diagram into a flow over its relationships, in order", () => {
    const { result } = readC4(
      [
        "C4Dynamic",
        "  title Sign in",
        '  Container(spa, "SPA")',
        '  Container(api, "API")',
        '  ContainerDb(db, "DB")',
        '  RelIndex(1, spa, api, "submits")',
        '  RelIndex(2, api, db, "checks")',
      ].join("\n"),
      at,
    );
    expect(result.flows).toEqual([
      {
        name: "Sign in",
        steps: [
          { key: "step-1", title: "submits", connectionKey: "rel-1", next: "step-2" },
          { key: "step-2", title: "checks", connectionKey: "rel-2" },
        ],
      },
    ]);
  });

  it("reports unread lines, unknown ends and an unclosed boundary", () => {
    const { problems } = readC4(
      [
        "C4Context",
        '  System(a, "A")',
        '  Boundary(b, "B") {',
        "  nonsense here",
        '  Rel(a, ghost, "x")',
      ].join("\n"),
      at,
    );
    expect(problems.map((p) => [p.code, p.line])).toEqual([
      ["MMD_C4_UNREAD_LINE", 4],
      ["MMD_C4_UNCLOSED_BOUNDARY", undefined],
      ["MMD_C4_UNKNOWN_END", 5],
    ]);
  });
});

describe("C4 elements drawn as catalog services (ADR-0017)", () => {
  const read = (line: string) => readC4(`C4Container\n  ${line}`, at);

  it("maps a container whose technology names an AWS service (spec scenario)", () => {
    const { result, problems } = read('Container(api, "Orders API", "AWS Lambda", "Takes orders")');
    expect(result.components[0]).toMatchObject({
      name: "Orders API",
      type: "aws-compute",
      cloudServiceId: "lambda",
      technology: "AWS Lambda",
      description: "Takes orders",
    });
    expect(problems).toEqual([
      expect.objectContaining({ code: "MMD_C4_CATALOG_SERVICE", severity: "info", line: 2 }),
    ]);
  });

  it.each([
    ['ContainerDb(db, "Orders DB", "DynamoDB")', "dynamodb"],
    ['ContainerQueue(q, "Events", "Amazon SQS")', "sqs"],
    ['Container(api, "API", "Go, AWS Lambda")', "lambda"],
    ['Container(bus, "Bus", "Apache Kafka")', "kafka"],
  ])("maps %s", (line, service) => {
    expect(read(line).result.components[0]).toMatchObject({ cloudServiceId: service });
  });

  it("maps by sprite before technology", () => {
    const { result } = read('Container(api, "API", "Go", $sprite="logos:aws-ecs")');
    expect(result.components[0]).toMatchObject({ cloudServiceId: "ecs", technology: "Go" });
  });

  it.each([
    'Container(web, "Shop", "React")',
    'Container(api, "API", "Go")',
    'ContainerDb(db, "Orders", "PostgreSQL")',
    'Container(x, "X", "Storage")',
  ])("keeps %s a C4 element (spec scenario)", (line) => {
    const { result, problems } = read(line);
    expect(result.components[0].type).toBe("container");
    expect(result.components[0].cloudServiceId).toBeUndefined();
    expect(problems).toEqual([]);
  });

  it("never maps a person", () => {
    const { result } = readC4('C4Context\n  Person(u, "User", $sprite="logos:aws-lambda")', at);
    expect(result.components[0].type).toBe("person");
  });
});

describe("GCP services the catalog lacked (ADR-0017)", () => {
  it.each([
    ["Google Pub/Sub", "pubsub"],
    ["GCP Cloud Functions", "cloudfunctions"],
    ["Google Firestore", "firestore"],
    ["Google Memorystore", "memorystore"],
  ])("%s maps to %s", (technology, service) => {
    const { result } = readC4(`C4Container\n  Container(x, "X", "${technology}")`, at);
    expect(result.components[0]).toMatchObject({ cloudServiceId: service });
  });
});

describe("C4 boundaries with a meaning (ADR-0017)", () => {
  it("reads a bounded context from Boundary's type argument (spec scenario)", () => {
    const { result, problems } = readC4(
      [
        "C4Container",
        '  Boundary(orders, "Pedidos", "bounded context") {',
        '    Container(api, "Orders API")',
        "  }",
      ].join("\n"),
      at,
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.orders).toMatchObject({ type: "panel", boundaryType: "bounded-context" });
    expect(byKey.orders.description).toBeUndefined();
    expect(byKey.api.parentKey).toBe("orders");
  });

  it.each([
    ['Boundary(q, "Pagamento", "quantum")', "quantum"],
    ['Boundary(n, "Private", "VPC")', "network"],
    ['System_Boundary(s, "Shop")', "system"],
    ['Enterprise_Boundary(e, "Bank")', "system"],
  ])("%s is a %s", (line, type) => {
    const { result } = readC4(`C4Container\n  ${line} {\n  }`, at);
    expect(result.components[0]).toMatchObject({ boundaryType: type });
  });

  it("keeps a word it does not know in the description, with no type", () => {
    const { result } = readC4('C4Container\n  Boundary(t, "Team A", "squad") {\n  }', at);
    expect(result.components[0].boundaryType).toBeUndefined();
    expect(result.components[0].description).toBe("squad");
  });
});

describe("C4 domains are a field, not a panel (ADR-0017 amendment)", () => {
  const text = [
    "C4Container",
    '  Boundary(sales, "Sales", "domain") {',
    '    Boundary(ordering, "Ordering", "bounded context") {',
    '      Container(orders, "Orders", "Go")',
    "    }",
    '    Boundary(catalog, "Catalog", "bounded context") {',
    '      Container(products, "Products", "Go")',
    "    }",
    "  }",
    '  Boundary(pay, "Payments", "bounded context") {',
    '    Container(p, "Payments API", "Go")',
    "  }",
    '  Rel(ordering, pay, "customer / supplier", "REST")',
  ].join("\n");

  it("draws no panel for the domain, and the contexts inside carry its name", () => {
    const { result } = readC4(text, at);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.sales).toBeUndefined();
    expect(byKey.ordering).toMatchObject({ type: "panel", domain: "Sales" });
    expect(byKey.ordering.parentKey).toBeUndefined();
    expect(byKey.catalog).toMatchObject({ domain: "Sales" });
    expect(byKey.pay.domain).toBeUndefined();
    expect(byKey.orders.parentKey).toBe("ordering");
  });

  it("closes the domain's brace without an unclosed-boundary warning", () => {
    const { problems } = readC4(text, at);
    expect(problems.map((p) => p.code)).not.toContain("MMD_C4_UNCLOSED_BOUNDARY");
  });

  it("keeps a plain Boundary a panel that groups", () => {
    const { result } = readC4(
      'C4Container\n  Boundary(g, "Sales domain") {\n    Container(a, "A", "Go")\n  }',
      at,
    );
    expect(result.components.find((c) => c.key === "g")).toMatchObject({ type: "panel" });
  });
});

describe("C4 sprites from the icon library (ADR-0017)", () => {
  it("keeps the C4 type and wears the icon", () => {
    const { result } = readC4(
      'C4Container\n  System_Ext(cb, "Core Banking", "Ledger", $sprite="icon:core-banking")',
      { ...at, resolveIcon: () => "icon-1" },
    );
    expect(result.components[0]).toMatchObject({ type: "system", iconId: "icon-1" });
    expect(result.components[0].cloudServiceId).toBeUndefined();
  });
});
