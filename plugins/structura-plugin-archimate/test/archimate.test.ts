import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { toExchange } from "../src/exchange/export";
import { ELEMENT_TYPES, elementOfComponent, slugOf } from "../src/exchange/elements";
import { readArchimate } from "../src/exchange/read";
import { archimateLanguage, importArchimate, looksLikeArchimate } from "../src/language";
import { setHostLayout } from "../src/layout";
import { ARCHIMATE_PACK } from "../src/pack";
import { forgetImport, recallImport, setStorage } from "../src/remember";
import { parseXml } from "../src/xml";
import type {
  DiagramSnapshot,
  ImportContext,
  ImportResult,
  PluginComponentSnapshot,
  PluginLayout,
} from "../src/types/plugin.types";

const fixture = readFileSync(new URL("./fixtures/orders.archimate.xml", import.meta.url), "utf8");
const ctx: ImportContext = {
  existingComponents: {},
  existingConnections: {},
  anchor: { x: 100, y: 50 },
};
const parse = (source: string) => archimateLanguage.parse!(source, ctx) as Promise<ImportResult>;
const codes = (source: string) =>
  (archimateLanguage.validate(source) as Array<{ code: string }>).map((p) => p.code);

const stubLayout: PluginLayout = {
  arrange: async () => ({ boxes: {} }),
  place: async ({ graph }) => ({
    boxes: Object.fromEntries(
      graph.components.map((c, i) => [c.key, { x: i * 10, y: 0, width: 200, height: 100 }]),
    ),
  }),
};
afterEach(() => setHostLayout(undefined));

describe("the XML reader", () => {
  it("reads attributes, text, entities, CDATA and comments, with lines", () => {
    const root = parseXml(
      '<?xml version="1.0"?>\n<!-- c -->\n<a x="1 &amp; 2" y=\'q\'>\n  <b>t &lt; u<![CDATA[ <raw> ]]></b>\n  <c/>\n</a>',
    );
    expect(root.attributes).toEqual({ x: "1 & 2", y: "q" });
    expect(root.children.map((c) => [c.name, c.line])).toEqual([
      ["b", 4],
      ["c", 5],
    ]);
    expect(root.children[0].text).toBe("t < u <raw> ");
  });

  it("says where the text stops being XML", () => {
    expect(() => parseXml("<a>\n<b>\n</a>")).toThrow(/does not close/);
    expect(() => parseXml("<a><b></a>")).toThrow();
    expect(() => parseXml("<a x=1/>")).toThrow(/attribute/);
    expect(() => parseXml("")).toThrow();
  });
});

describe("ArchiMate recognition and problems", () => {
  it("recognises an exchange file, and nothing else", () => {
    expect(looksLikeArchimate(fixture)).toBe(true);
    expect(looksLikeArchimate('{"nodes": []}')).toBe(false);
    expect(looksLikeArchimate("<model><x/></model>")).toBe(false);
  });

  it("is clean for the example, except what it leaves out", () => {
    expect(codes(fixture)).toEqual(["ARCHIMATE_JUNCTION_NOT_DRAWN"]);
  });

  it("reports XML that is not well-formed, a wrong root, duplicates, unknown types and dangling ends", () => {
    expect(codes("<model")).toEqual(["ARCHIMATE_XML_INVALID"]);
    expect(codes("<root/>")).toEqual(["ARCHIMATE_NOT_A_MODEL"]);
    const bad = `<model xmlns="http://www.opengroup.org/xsd/archimate/3.0/" xmlns:xsi="x">
  <elements>
    <element identifier="a" xsi:type="BusinessActor"/>
    <element identifier="a" xsi:type="BusinessActor"/>
    <element identifier="b" xsi:type="Toaster"/>
    <element xsi:type="Goal"/>
  </elements>
  <relationships>
    <relationship identifier="r" source="a" target="zzz" xsi:type="Serving"/>
    <relationship identifier="s" source="a" target="r" xsi:type="Association"/>
  </relationships>
</model>`;
    expect(codes(bad)).toEqual([
      "ARCHIMATE_DUPLICATE_ID",
      "ARCHIMATE_UNKNOWN_ELEMENT_TYPE",
      "ARCHIMATE_MISSING_IDENTIFIER",
      "ARCHIMATE_DANGLING_RELATIONSHIP",
      "ARCHIMATE_RELATIONSHIP_OF_RELATIONSHIP",
    ]);
    const lines = (archimateLanguage.validate(bad) as Array<{ line?: number }>).map((p) => p.line);
    expect(lines).toEqual([4, 5, 6, 9, 10]);
  });
});

describe("ArchiMate import", () => {
  it("draws the first view's elements as pack elements, with their relationships", async () => {
    setHostLayout(stubLayout);
    const result = await parse(fixture);
    // The first view shows Customer, Order handling and Shop; Order and Cluster are in no view.
    expect(result.components.map((c) => [c.key, c.type, c.cloudServiceId, c.name])).toEqual([
      ["id-1", "structura-plugin-archimate/business", "business-actor", "Customer"],
      ["id-2", "structura-plugin-archimate/business", "business-service", "Order handling"],
      ["id-3", "structura-plugin-archimate/application", "application-component", "Shop"],
    ]);
    expect(result.components[1].description).toBe("Takes and tracks orders <24/7>.");
    expect(result.components[2]).toMatchObject({ x: 120, y: 50 });
    expect(result.connections.map((c) => [c.source, c.target, c.technology, c.label])).toEqual([
      ["id-1", "id-2", "Serving", undefined],
      ["id-3", "id-2", "Realization", "implements"],
    ]);
    expect(result.warnings.some((w) => w.includes("Drew the view"))).toBe(true);
  });

  it("draws every element and relationship when the model has no views", async () => {
    const noViews = fixture.replace(/<views>[\s\S]*<\/views>/, "");
    const result = await parse(noViews);
    expect(result.components.map((c) => c.key)).toEqual(["id-1", "id-2", "id-3", "id-4", "id-5"]);
    expect(result.connections).toHaveLength(4);
  });

  it("draws nothing for text that is not a model, and says why", async () => {
    const result = await parse("<oops");
    expect(result.components).toEqual([]);
    expect(result.warnings[0]).toMatch(/not well-formed/);
  });
});

describe("what of a model is drawn", () => {
  const draw = (options: Parameters<typeof importArchimate>[2]) =>
    importArchimate(fixture, ctx, options).then((r) => r.components.map((c) => c.key));

  it("draws the first view by default, every element for `all`, or a view by its identifier", async () => {
    expect(await draw({})).toEqual(["id-1", "id-2", "id-3"]);
    expect(await draw({ view: "all" })).toEqual(["id-1", "id-2", "id-3", "id-4", "id-5"]);
    // The second view has no nodes: it draws nothing.
    expect(await draw({ view: "id-v2" })).toEqual([]);
    expect(await draw({ view: "id-v1" })).toEqual(["id-1", "id-2", "id-3"]);
  });

  it("keeps only the layers asked for, with the relationships between what remains", async () => {
    const result = await importArchimate(fixture, ctx, {
      view: "all",
      layers: ["application", "technology"],
    });
    expect(result.components.map((c) => c.key)).toEqual(["id-3", "id-4", "id-5"]);
    expect(result.connections.map((c) => `${c.source}>${c.target}`)).toEqual([
      "id-3>id-4",
      "id-5>id-3",
    ]);
  });
});

describe("remembering the last import", () => {
  const memory = new Map<string, unknown>();
  afterEach(() => {
    setStorage(undefined);
    memory.clear();
  });
  const useMemory = () =>
    setStorage({
      get: async <T>(key: string) => (memory.get(key) as T | undefined) ?? null,
      set: async <T>(key: string, value: T) => void memory.set(key, value),
      remove: async (key: string) => void memory.delete(key),
    });

  it("recognises the file by the names of what it drew, and nothing else", async () => {
    useMemory();
    setHostLayout(stubLayout);
    const result = await parse(fixture);
    const names = result.components.map((c) => c.name);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await recallImport([...names].reverse())).toBe(fixture);
    expect(await recallImport([...names, "Another"])).toBeNull();
    // Starting from the diagram forgets it.
    await forgetImport();
    expect(await recallImport(names)).toBeNull();
    expect(await recallImport(["Customer"])).toBeNull();
  });

  it("recalls nothing without storage", async () => {
    expect(await recallImport(["Customer"])).toBeNull();
  });
});

describe("ArchiMate export", () => {
  const component = (
    id: string,
    type: string,
    label: string,
    extra: Partial<PluginComponentSnapshot> = {},
  ): PluginComponentSnapshot => ({
    id,
    type,
    label,
    description: "",
    parentId: null,
    position: { x: 10.4, y: 20 },
    size: null,
    tags: [],
    serviceId: null,
    cloudServiceId: null,
    technology: null,
    linkedDiagramId: null,
    ...extra,
  });
  const snapshot: DiagramSnapshot = {
    id: "d",
    name: "Orders & <billing>",
    description: null,
    components: [
      component("a", "structura-plugin-archimate/business", "Customer", {
        cloudServiceId: "business-actor",
      }),
      component("b", "container", 'Shop "API"', { description: "a < b" }),
      component("c", "person", "Clerk"),
      component("t", "text", "a note"),
      component("d", "db-table", "Orders"),
    ],
    connections: [
      {
        id: "x",
        sourceId: "a",
        targetId: "b",
        label: "uses",
        description: null,
        technology: "Serving",
      },
      { id: "y", sourceId: "b", targetId: "d", label: "", description: null, technology: null },
      { id: "z", sourceId: "b", targetId: "t", label: "", description: null, technology: null },
    ],
  };

  it("writes a model the reader reads back, with types, relationships and a view", () => {
    const xml = toExchange(snapshot);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<name xml:lang="en">Orders &amp; &lt;billing&gt;</name>');
    const read = readArchimate(xml);
    expect(read.problems).toEqual([]);
    expect(read.elements.map((e) => [e.type, e.name])).toEqual([
      ["BusinessActor", "Customer"],
      ["ApplicationComponent", 'Shop "API"'],
      ["BusinessActor", "Clerk"],
      ["DataObject", "Orders"],
    ]);
    expect(read.elements[1].documentation).toBe("a < b");
    // The text element and the connection to it are not exported.
    expect(read.relationships.map((r) => [r.type, r.name])).toEqual([
      ["Serving", "uses"],
      ["Association", undefined],
    ]);
    expect(read.views).toHaveLength(1);
    expect(read.views[0].elementRefs).toHaveLength(4);
    expect(xml).toContain('x="10" y="20" w="120" h="55"');
  });

  it("round-trips an import: the same elements and relationships come back", async () => {
    setHostLayout(stubLayout);
    const imported = await parse(fixture.replace(/<views>[\s\S]*<\/views>/, ""));
    const diagram: DiagramSnapshot = {
      id: "d",
      name: "Round trip",
      description: null,
      components: imported.components.map((c) =>
        component(c.key, c.type ?? "container", c.name, {
          description: c.description ?? "",
          cloudServiceId: c.cloudServiceId ?? null,
        }),
      ),
      connections: imported.connections.map((c) => ({
        id: c.key ?? "",
        sourceId: c.source,
        targetId: c.target,
        label: c.label ?? "",
        description: null,
        technology: c.technology ?? null,
      })),
    };
    const back = readArchimate(toExchange(diagram));
    const before = readArchimate(fixture);
    expect(back.elements.map((e) => [e.type, e.name])).toEqual(
      before.elements.map((e) => [e.type, e.name]),
    );
    expect(back.relationships.map((r) => [r.type, r.name])).toEqual(
      before.relationships.map((r) => [r.type, r.name]),
    );
  });
});

describe("the element pack", () => {
  it("has a service and an icon for every element type, in its layer's category", () => {
    const services = ARCHIMATE_PACK.services ?? [];
    expect(services).toHaveLength(ELEMENT_TYPES.length);
    const categories = new Set((ARCHIMATE_PACK.categories ?? []).map((c) => c.id));
    for (const service of services) {
      expect(categories.has(service.category)).toBe(true);
      expect(ARCHIMATE_PACK.icons?.[service.icon]).toContain("<svg");
    }
    expect(new Set(services.map((s) => s.id)).size).toBe(services.length);
  });

  it("maps a component back to its element type from its layer type and catalog service", () => {
    expect(
      elementOfComponent("structura-plugin-archimate/application", slugOf("ApplicationComponent"))
        ?.xsi,
    ).toBe("ApplicationComponent");
    expect(elementOfComponent("container", "application-component")).toBeUndefined();
    expect(elementOfComponent("structura-plugin-archimate/application", null)).toBeUndefined();
  });
});
