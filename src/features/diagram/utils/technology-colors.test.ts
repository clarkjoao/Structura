import { describe, expect, it } from "vitest";
import type { Connection } from "../model/connection.types";
import {
  isHexColor,
  planTechnologyColors,
  technologyColorRows,
  TECHNOLOGY_PALETTE,
  technologyColorsRepeat,
} from "./technology-colors";

const conn = (id: string, extra: Partial<Connection> = {}): Connection =>
  ({ id, sourceId: "a", targetId: "b", label: "", ...extra }) as Connection;

describe("planTechnologyColors", () => {
  it("gives one colour per technology, trimmed and case-insensitive", () => {
    const plan = planTechnologyColors([
      conn("1", { technology: "Kafka" }),
      conn("2", { technology: " kafka " }),
      conn("3", { technology: "HTTP" }),
    ]);
    expect(plan.assignments["1"]).toBe(plan.assignments["2"]);
    expect(plan.assignments["3"]).not.toBe(plan.assignments["1"]);
    expect(plan.technologyCount).toBe(2);
  });

  it("leaves out coloured connections and those with no technology", () => {
    const plan = planTechnologyColors([
      conn("red", { technology: "Kafka", style: { color: "#ff0000" } }),
      conn("none"),
      conn("blank", { technology: "   " }),
    ]);
    expect(plan.assignments).toEqual({});
    expect(plan.technologyCount).toBe(0);
  });

  it("is deterministic: palette order follows first use", () => {
    const cs = [conn("1", { technology: "HTTP" }), conn("2", { technology: "Kafka" })];
    expect(planTechnologyColors(cs).assignments).toEqual({
      "1": TECHNOLOGY_PALETTE[0],
      "2": TECHNOLOGY_PALETTE[1],
    });
  });

  it("skips palette colours already in use, so new colours never look like existing ones", () => {
    const plan = planTechnologyColors([
      conn("http", { technology: "HTTP", style: { color: TECHNOLOGY_PALETTE[0]!.toUpperCase() } }),
      conn("grpc", { technology: "gRPC" }),
    ]);
    expect(plan.assignments["grpc"]).toBe(TECHNOLOGY_PALETTE[1]);
    expect(plan.freeColors).toBe(TECHNOLOGY_PALETTE.length - 1);
  });

  it("warns once more technologies than free colours", () => {
    const used = TECHNOLOGY_PALETTE.slice(0, 7).map((color, i) =>
      conn(`u${i}`, { technology: `U${i}`, style: { color } }),
    );
    const plan = planTechnologyColors([
      ...used,
      conn("a", { technology: "A" }),
      conn("b", { technology: "B" }),
    ]);
    expect(plan.assignments["a"]).toBe(TECHNOLOGY_PALETTE[7]);
    expect(technologyColorsRepeat(plan)).toBe(true);
  });

  it("repeats colours past the palette, and says so", () => {
    const cs = Array.from({ length: 10 }, (_, i) => conn(`${i}`, { technology: `T${i}` }));
    const plan = planTechnologyColors(cs);
    expect(plan.technologyCount).toBe(10);
    expect(technologyColorsRepeat(plan)).toBe(true);
    expect(plan.assignments["8"]).toBe(TECHNOLOGY_PALETTE[0]);
    expect(technologyColorsRepeat(planTechnologyColors(cs.slice(0, 8)))).toBe(false);
  });
});

describe("technologyColorRows", () => {
  it("lists each technology once with its shared colour, none, or mixed", () => {
    const rows = technologyColorRows([
      conn("1", { technology: "Kafka", style: { color: "#EA580C" } }),
      conn("2", { technology: "kafka", style: { color: "#ea580c" } }),
      conn("3", { technology: "HTTP" }),
      conn("4", { technology: "gRPC", style: { color: "#3b82f6" } }),
      conn("5", { technology: "gRPC" }),
      conn("6"),
    ]);
    expect(rows).toEqual([
      { key: "kafka", label: "Kafka", count: 2, color: "#ea580c" },
      { key: "http", label: "HTTP", count: 1, color: null },
      { key: "grpc", label: "gRPC", count: 2, color: "mixed" },
    ]);
  });
});

describe("isHexColor", () => {
  it("accepts #rgb and #rrggbb only", () => {
    expect(isHexColor("#abc")).toBe(true);
    expect(isHexColor("#A1B2C3")).toBe(true);
    expect(isHexColor("red")).toBe(false);
    expect(isHexColor("#12345")).toBe(false);
  });
});
