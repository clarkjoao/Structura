import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import "@/features/elements/bootstrap";
import { parseDrawioXml } from "./import-drawio";

const model = (cells: string) =>
  `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;
const file = (cells: string) =>
  `<mxfile><diagram id="a" name="p">${model(cells)}</diagram></mxfile>`;
const geo = (x: number, y: number, w = 60, h = 60) =>
  `<mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/>`;
const vertex = (id: string, style: string, value = "", x = 0, y = 0) =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="1">${geo(x, y)}</mxCell>`;
const edge = (id: string, source: string, target: string, style = "", value = "") =>
  `<mxCell id="${id}" value="${value}" style="${style}" edge="1" source="${source}" target="${target}" parent="1"/>`;

const parse = (xml: string) => parseDrawioXml(xml, { x: 0, y: 0 }, {});
const byName = (r: ReturnType<typeof parse>, name: string) =>
  r.components.find((c) => c.name === name);

describe("importing diagrams drawn in draw.io (not exported by Structura)", () => {
  it("reads a UML actor as a person, with its HTML label stripped", () => {
    const r = parse(file(vertex("a1", "shape=umlActor;", "&lt;b&gt;Bob&lt;/b&gt;")));
    expect(byName(r, "Bob")?.type).toBe("person");
  });

  it("names an unlabeled UML actor 'Person'", () => {
    const r = parse(file(vertex("a1", "shape=umlActor;")));
    expect(r.components[0]).toMatchObject({ name: "Person", type: "person" });
  });

  it("maps an AWS4 product icon to an AWS element named after its icon", () => {
    const r = parse(
      file(vertex("a2", "shape=mxgraph.aws4.productIcon;prIcon=mxgraph.aws4.lambda;")),
    );
    expect(r.components).toHaveLength(1);
    expect(r.components[0]!.name).toBe("lambda");
    expect(r.components[0]!.type).toMatch(/^aws-/);
  });

  it("maps an AWS3 shape, keeping the label as the name", () => {
    const r = parse(file(vertex("a3", "shape=mxgraph.aws3.s3;", "Bucket")));
    expect(byName(r, "Bucket")?.type).toMatch(/^aws-/);
  });

  it("keeps any other named shape as a component, with the shape as its technology", () => {
    const r = parse(file(vertex("a4", "shape=cylinder3;")));
    expect(r.components[0]).toMatchObject({
      type: "component",
      name: "cylinder3",
      technology: "cylinder3",
    });
  });

  it("keeps a plain labelled box as an unknown element rather than dropping it", () => {
    const r = parse(file(vertex("a5", "rounded=1;", "Mystery")));
    expect(byName(r, "Mystery")?.type).toBe("unknown");
    expect(r.layouts).toHaveLength(1);
  });

  it("turns a dashed box into a panel", () => {
    const r = parse(file(vertex("a6", "rounded=0;dashed=1;", "Zone")));
    expect(byName(r, "Zone")?.type).toBe("panel");
  });

  it("reads C4 objects by their c4Type, name and technology", () => {
    const r = parse(
      file(
        `<object id="o1" c4Name="Shop" c4Type="Software System" c4Description="sells"><mxCell style="rounded=1" vertex="1" parent="1">${geo(0, 0, 100, 50)}</mxCell></object>` +
          `<object id="o2" c4Name="Api" c4Type="Container" c4Technology="Go"><mxCell style="rounded=1" vertex="1" parent="1">${geo(200, 0, 100, 50)}</mxCell></object>`,
      ),
    );
    expect(byName(r, "Shop")).toMatchObject({ type: "system" });
    expect(byName(r, "Api")).toMatchObject({ type: "container", technology: "Go" });
  });

  it("skips a C4 object without an id and reports it", () => {
    const r = parse(
      file(
        `<object c4Name="NoId" c4Type="Container"><mxCell vertex="1" parent="1">${geo(0, 0)}</mxCell></object>`,
      ),
    );
    expect(r.components).toEqual([]);
    expect(r.skipped).toContain("object:missing-id");
  });

  it("keeps a C4 object of an unknown type, and one with no inner cell, as unknown", () => {
    const r = parse(
      file(
        `<object id="o3" label="Weird" c4Type="Alien"><mxCell vertex="1" parent="1">${geo(0, 0, 10, 10)}</mxCell></object>` +
          `<object id="o4" label="Bare" c4Type="Person"/>`,
      ),
    );
    expect(byName(r, "Weird")?.type).toBe("unknown");
    expect(byName(r, "Bare")?.type).toBe("unknown");
  });

  it("maps draw.io edge styles to Structura's and defaults to the editable step", () => {
    const r = parse(
      file(
        vertex("a", "shape=umlActor;", "A") +
          vertex("b", "shape=umlActor;", "B", 100) +
          edge("e1", "a", "b", "edgeStyle=orthogonalEdgeStyle;", "step") +
          edge("e2", "a", "b", "edgeStyle=none;", "straight") +
          edge("e3", "a", "b", "edgeStyle=entityRelationEdgeStyle;", "bezier") +
          edge("e4", "a", "b", "", "default"),
      ),
    );
    const style = (label: string) => r.connections.find((c) => c.label === label)?.style;
    expect(style("step")).toEqual({ edgeStyle: "step" });
    expect(style("straight")).toEqual({ edgeStyle: "straight" });
    expect(style("bezier")).toEqual({ edgeStyle: "bezier" });
    expect(style("default")).toEqual({ edgeStyle: "editable-step" });
  });

  it("drops an edge whose endpoint is not in the import and lists it as skipped", () => {
    const r = parse(file(vertex("a", "shape=umlActor;", "A") + edge("dangling", "a", "ghost")));
    expect(r.connections).toEqual([]);
    expect(r.skipped).toContain("dangling");
  });

  it("ignores the root cells 0 and 1", () => {
    expect(parse(file("")).components).toEqual([]);
  });

  it("reads a draw.io desktop file whose diagram is compressed", () => {
    const inner = model(vertex("a1", "shape=umlActor;", "Zed"));
    const packed = deflateRawSync(Buffer.from(encodeURIComponent(inner), "latin1")).toString(
      "base64",
    );
    const r = parse(`<mxfile><diagram id="a" name="p">${packed}</diagram></mxfile>`);
    expect(byName(r, "Zed")?.type).toBe("person");
  });

  it("returns an empty result for a compressed payload that does not inflate", () => {
    const r = parse(`<mxfile><diagram id="a">AAAAAAAAAAAAAAAA</diagram></mxfile>`);
    expect(r).toEqual({ components: [], connections: [], layouts: [], skipped: [] });
  });

  it("returns an empty result for text that is not XML", () => {
    expect(parse("not xml <<")).toEqual({
      components: [],
      connections: [],
      layouts: [],
      skipped: [],
    });
  });

  it("shifts the import so its top-left lands on the paste point", () => {
    const xml = file(vertex("a", "shape=umlActor;", "A", 500, 500));
    const at = (x: number, y: number) => parseDrawioXml(xml, { x, y }, {}).layouts[0]!;
    const a = at(0, 0);
    const b = at(100, 100);
    expect(b.x - a.x).toBe(100);
    expect(b.y - a.y).toBe(100);
  });

  it("links an object to a registered service by name, ignoring case", () => {
    const r = parseDrawioXml(
      file(
        `<object id="o1" c4Name="Billing" c4Type="Software System" registryService="Payments"><mxCell vertex="1" parent="1">${geo(0, 0)}</mxCell></object>`,
      ),
      { x: 0, y: 0 },
      { s1: { id: "s1", name: "payments" } },
    );
    expect(byName(r, "Billing")).toMatchObject({ serviceId: "s1" });
  });
});
