import { describe, expect, it } from "vitest";
import { contractHeightFor } from "@/features/diagram/model/layout.constants";
import type { Component } from "@/features/diagram/model/component.types";
import { contractElement } from "./contract.element";

const base = { id: "c1", name: "CreateOrder", description: "" };

describe("contract element", () => {
  it("creates an empty contract at its empty height", () => {
    const comp = contractElement.model.createComponent(base as never, {} as never);
    expect(comp).toMatchObject({ type: "contract", requestFields: [], responseFields: [] });
    expect(contractElement.model.defaultSize).toEqual({
      width: 240,
      height: contractHeightFor(0, 0),
    });
  });

  it("grows with its field lists", () => {
    expect(contractHeightFor(3, 2)).toBeGreaterThan(contractHeightFor(1, 1));
    expect(contractHeightFor(0, 0)).toBeGreaterThan(0);
  });

  it("exports as a passthrough that lists both field lists", () => {
    const comp = {
      ...base,
      type: "contract",
      requestFields: [{ id: "a", name: "sku", fieldType: "string" }],
      responseFields: [{ id: "b", name: "orderId", fieldType: "int" }],
    } as unknown as Component;
    const node = contractElement.export!.drawio!.toExportNode(comp, {
      id: "c1",
    } as never) as unknown as { kind: string; description: string };
    expect(node.kind).toBe("passthrough");
    expect(node.description).toContain("sku: string");
    expect(node.description).toContain("orderId: int");
  });
});
