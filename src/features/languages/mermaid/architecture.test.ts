import { describe, expect, it } from "vitest";
import "@/features/elements/bootstrap";
import { readArchitecture } from "./architecture";

const at = { anchor: { x: 0, y: 0 } };
const read = (body: string) => readArchitecture(`architecture-beta\n${body}`, at);

describe("architecture-beta (ADR-0015)", () => {
  it("reads the documentation's example: a group holding two services and an edge", () => {
    const { result, problems } = read(
      [
        "  group api(cloud)[API]",
        "  service db(database)[Database] in api",
        "  service server(server)[Server] in api",
        "  db:L -- R:server",
      ].join("\n"),
    );
    expect(problems).toEqual([]);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.api).toMatchObject({ type: "panel", name: "API" });
    expect(byKey.db).toMatchObject({
      type: "process-node",
      flowShape: "cylinder",
      parentKey: "api",
    });
    expect(byKey.server).toMatchObject({ type: "container", parentKey: "api" });
    expect(byKey.api.width).toBeGreaterThan(0);
    expect(result.connections).toEqual([{ source: "db", target: "server" }]);
  });

  it("turns icon names into catalog services (spec scenario)", () => {
    const { result } = read(
      [
        "  group vpc(cloud)[VPC]",
        "  service fn(logos:aws-lambda)[Handler] in vpc",
        "  service bucket(logos:aws-s3)[Uploads]",
        "  service run(logos:google-cloud-run)[Web]",
        "  service odd(logos:nothing-here)[Odd]",
      ].join("\n"),
    );
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    expect(byKey.fn).toMatchObject({
      type: "aws-compute",
      cloudServiceId: "lambda",
      parentKey: "vpc",
    });
    expect(byKey.bucket).toMatchObject({ cloudServiceId: "s3" });
    expect(byKey.run).toMatchObject({ cloudServiceId: "cloudrun" });
    expect(byKey.odd).toMatchObject({ type: "container", technology: "logos:nothing-here" });
  });

  it("follows arrowheads, drops {group} modifiers and reads junctions", () => {
    const { result, problems } = read(
      [
        "  group g(cloud)[G]",
        "  service a(server)[A] in g",
        "  service b(server)[B]",
        "  junction j",
        "  a{group}:R --> L:b",
        "  a:B <-- T:j",
      ].join("\n"),
    );
    expect(problems).toEqual([]);
    expect(result.connections).toEqual([
      { source: "a", target: "b" },
      { source: "j", target: "a" },
    ]);
    expect(result.components.find((c) => c.key === "j")).toMatchObject({
      flowShape: "junction-or",
    });
  });

  it("reports what it cannot read, with the line", () => {
    const { problems } = read(
      ["  service a(server)[A] in nowhere", "  a:R -- L:ghost", "  ???"].join("\n"),
    );
    expect(problems.map((p) => [p.code, p.severity, p.line])).toEqual([
      ["MMD_ARCH_UNREAD_LINE", "error", 4],
      ["MMD_ARCH_UNKNOWN_PARENT", "warning", 2],
      ["MMD_ARCH_UNKNOWN_END", "error", 3],
    ]);
  });
});

describe("architecture-beta groups with a meaning (ADR-0017)", () => {
  it("reads a quantum from the group's icon (spec scenario)", () => {
    const { result, problems } = read(
      "  group pay(quantum)[Pagamento]\n  service api(server)[Payment API] in pay",
    );
    expect(problems).toEqual([]);
    expect(result.components.find((c) => c.key === "pay")).toMatchObject({
      type: "panel",
      boundaryType: "quantum",
    });
  });

  it.each([
    ["bounded-context", "bounded-context"],
    ["bc", "bounded-context"],
    ["network", "network"],
  ])("a group with icon %s is a %s", (icon, type) => {
    const { result } = read(`  group g(${icon})[G]`);
    expect(result.components[0]).toMatchObject({ boundaryType: type });
  });

  it("a cloud group has no type", () => {
    const { result } = read("  group g(cloud)[AWS]");
    expect(result.components[0].boundaryType).toBeUndefined();
  });
});

describe("library icons by name (ADR-0017)", () => {
  const withLibrary = {
    ...at,
    resolveIcon: (name: string) => (name.toLowerCase() === "core-banking" ? "icon-1" : null),
  };

  it("draws a service with an icon of the library (spec scenario)", () => {
    const { result } = readArchitecture(
      "architecture-beta\n  service cb(icon:core-banking)[Core Banking]",
      withLibrary,
    );
    expect(result.components[0]).toMatchObject({
      name: "Core Banking",
      type: "container",
      iconId: "icon-1",
    });
    expect(result.warnings).toEqual([]);
  });

  it("warns about a name the library does not have, and draws the service without it", () => {
    const { result } = readArchitecture(
      "architecture-beta\n  service x(icon:mainframe)[Mainframe]",
      withLibrary,
    );
    expect(result.components[0].iconId).toBeUndefined();
    expect(result.warnings).toEqual([expect.stringContaining("MMD_ICON_UNKNOWN")]);
  });

  it("says nothing without a library to look in (validation)", () => {
    const { result, problems } = read("  service x(icon:mainframe)[Mainframe]");
    expect(problems).toEqual([]);
    expect(result.warnings).toEqual([]);
  });
});
