import { describe, expect, it } from "vitest";
import { importOpscr } from "./import-opscr";
import { opscrLanguage, problemCode } from "./language";

const ORDERS = `apiVersion: opscr.dev/v1
kind: BoundedContext
metadata:
  name: orders
---
apiVersion: opscr.dev/v1
kind: Application
metadata:
  name: orders-api
spec:
  provider: EKS
  language: Java
---
apiVersion: opscr.dev/v1
kind: Relationship
metadata:
  name: orders-relationships
spec:
  edges:
    - { from: { kind: Application, id: orders-api }, to: { kind: BoundedContext, id: orders }, type: belongsTo }
`;

const ctx = { existingComponents: {}, existingConnections: {}, anchor: { x: 0, y: 0 } };

describe("opscr as a language (API 1.23)", () => {
  it("recognises manifests by their apiVersion", () => {
    expect(opscrLanguage.detect(ORDERS)).toBe(true);
    expect(opscrLanguage.detect("flowchart LR\n  A --> B")).toBe(false);
  });

  it("turns rule ids into stable codes", () => {
    expect(problemCode("eda/orphan-topic")).toBe("OPSCR_EDA_ORPHAN_TOPIC");
    expect(problemCode("schema")).toBe("OPSCR_SCHEMA");
    expect(problemCode(undefined)).toBe("OPSCR_DIAGNOSTIC");
  });

  it("reports opscr errors as located, coded problems", async () => {
    const broken = ORDERS.replace("provider: EKS", "provider: { name: EKS }");
    const problems = await opscrLanguage.validate(broken);
    const error = problems.find((p) => p.severity === "error");
    expect(error?.code).toMatch(/^OPSCR_/);
    expect(error?.line).toBeGreaterThan(0);
  });

  it("parses exactly what the importer it replaces produced", async () => {
    expect(await opscrLanguage.parse?.(ORDERS, ctx)).toEqual(await importOpscr(ORDERS, ctx));
  });

  it("carries the opscr-architect skill as its guide", () => {
    expect(opscrLanguage.guide).toContain("# opscr-architect");
  });
});
