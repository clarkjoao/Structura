import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDiagramStore } from "@/features/diagram";
import { isProcessNodeComponent } from "@/features/diagram/model/component.guards";
import { registerBuiltInLanguages } from "./bootstrap";
import type { LanguageContribution } from "./language.types";
import { getLanguage, registerLanguage, unregisterLanguage } from "./registry";
import { toDiagramSnapshot } from "@/features/plugins/snapshots";
import { exportMermaid } from "@/lib/export-service/export-mermaid";
import { detectLanguage, importText, listLanguages, readGuide, validateText } from "./service";

const plugin = (overrides: Partial<LanguageContribution> = {}): LanguageContribution => ({
  id: "acme:sample",
  label: { text: "Sample" },
  extensions: ["smp"],
  mime: "text/plain",
  detect: () => true,
  validate: () => [],
  parse: () => ({
    components: [
      { key: "a", name: "API", type: "container", x: 0, y: 0 },
      { key: "b", name: "DB", type: "container", x: 300, y: 0 },
    ],
    connections: [{ source: "a", target: "b", label: "reads" }],
    warnings: [],
  }),
  guide: () => Promise.resolve("# Sample"),
  ...overrides,
});

const added: string[] = [];
function addPlugin(contribution: LanguageContribution): void {
  registerLanguage(contribution, { contributed: true });
  added.push(contribution.id);
}

beforeEach(() => registerBuiltInLanguages());
afterEach(() => {
  for (const id of added.splice(0)) unregisterLanguage(id);
});

describe("language service", () => {
  it("lists Mermaid as a built-in that parses and serializes", () => {
    expect(listLanguages().find((l) => l.id === "mermaid")).toMatchObject({
      builtIn: true,
      canParse: true,
      canSerialize: true,
    });
  });

  it("tries built-ins first, so a plugin cannot claim Mermaid text", () => {
    addPlugin(plugin());
    expect(detectLanguage("flowchart LR\n  A --> B")?.id).toBe("mermaid");
    expect(detectLanguage("apiVersion: x")?.id).toBe("acme:sample");
  });

  it("returns null when no language recognises the text", () => {
    expect(detectLanguage("just prose")).toBeNull();
  });

  it("reports LANG_UNKNOWN for an id nobody registered", async () => {
    expect(await validateText("nope", "x")).toEqual([
      expect.objectContaining({ code: "LANG_UNKNOWN", severity: "error" }),
    ]);
  });

  it("turns a throwing validate into one LANG_VALIDATE_FAILED problem", async () => {
    addPlugin(
      plugin({
        validate: () => {
          throw new Error("boom");
        },
      }),
    );
    const problems = await validateText("acme:sample", "x");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      code: "LANG_VALIDATE_FAILED",
      message: { values: { error: "boom" } },
    });
  });

  it("reads a guide given as a string or a loader", async () => {
    addPlugin(plugin());
    expect(await readGuide("acme:sample")).toBe("# Sample");
    expect(await readGuide("mermaid")).toContain("# Mermaid in Structura");
    expect(await readGuide("nope")).toBeNull();
  });

  describe("importText", () => {
    let diagramId: string;
    let clockBase = Date.now();

    beforeEach(() => {
      clockBase += 100_000;
      vi.useFakeTimers({ now: clockBase });
      const store = useDiagramStore.getState();
      diagramId = store.addDiagram(`Language ${Math.random()}`, "container").id;
      store.openDiagram(diagramId);
      vi.advanceTimersByTime(2000);
    });
    afterEach(() => vi.useRealTimers());

    const count = () =>
      Object.keys(useDiagramStore.getState().diagrams[diagramId].snapshot.components).length;

    it("changes nothing when validation reports an error", async () => {
      addPlugin(
        plugin({ validate: () => [{ code: "X", severity: "error", message: { text: "bad" } }] }),
      );
      const before = useDiagramStore.getState().past.length;
      const outcome = await importText("acme:sample", "x");
      expect(outcome).toMatchObject({ ok: false, reason: "invalid" });
      expect(count()).toBe(0);
      expect(useDiagramStore.getState().past.length).toBe(before);
    });

    it("imports valid text as one undo step", async () => {
      addPlugin(plugin());
      const outcome = await importText("acme:sample", "x");
      expect(outcome.ok).toBe(true);
      expect(count()).toBe(2);
      vi.advanceTimersByTime(2000);
      useDiagramStore.getState().undo();
      expect(count()).toBe(0);
    });

    it("draws a Mermaid flowchart with its shapes, as one undo step (spec scenario)", async () => {
      const outcome = await importText(
        "mermaid",
        "flowchart LR\n  a([Start]) --> b{Paid?}\n  b -- Yes --> c[(Orders)]",
      );
      expect(outcome.ok).toBe(true);
      const snapshot = useDiagramStore.getState().diagrams[diagramId].snapshot;
      const shapes = Object.values(snapshot.components)
        .filter(isProcessNodeComponent)
        .map((c) => [c.name, c.flowShape])
        .sort();
      expect(shapes).toEqual([
        ["Orders", "cylinder"],
        ["Paid?", "diamond"],
        ["Start", "stadium"],
      ]);
      const labels = Object.values(snapshot.connections).map((c) => c.label ?? "");
      expect(labels).toHaveLength(2);
      expect(labels).toContain("Yes");
      vi.advanceTimersByTime(2000);
      useDiagramStore.getState().undo();
      expect(count()).toBe(0);
    });

    it("stops a Mermaid text with errors before anything is drawn", async () => {
      const outcome = await importText("mermaid", "flowchart LR\n  ??? not a line");
      expect(outcome).toMatchObject({ ok: false, reason: "invalid" });
      expect(count()).toBe(0);
    });

    it("keeps subgraph members inside their panel", async () => {
      await importText("mermaid", "flowchart LR\n  subgraph s [Billing]\n    x[Charge]\n  end");
      const components = Object.values(
        useDiagramStore.getState().diagrams[diagramId].snapshot.components,
      );
      const panel = components.find((c) => c.name === "Billing");
      expect(components.find((c) => c.name === "Charge")?.parentId).toBe(panel?.id);
    });

    it("imports a sequence diagram with its flow, and serializes it as the export does", async () => {
      const text = [
        "sequenceDiagram",
        "  title: Checkout",
        "  participant User",
        "  participant API",
        "  User->>API: pay(order)",
        "  alt approved",
        "    API-->>User: receipt",
        "  else declined",
        "    API-->>User: error",
        "  end",
      ].join("\n");
      const outcome = await importText("mermaid", text);
      expect(outcome.ok).toBe(true);

      const diagram = useDiagramStore.getState().diagrams[diagramId];
      const flows = Object.values(diagram.snapshot.flows);
      expect(flows.map((f) => f.name)).toEqual(["Checkout"]);
      expect(Object.values(flows[0].steps).some((s) => s.type === "condition")).toBe(true);

      const serialized = await getLanguage("mermaid")!.serialize!(toDiagramSnapshot(diagram));
      expect(serialized).toBe(
        exportMermaid(flows, diagram.snapshot.components, diagram.snapshot.connections),
      );
      expect(serialized).toContain("alt approved");
    });

    it("draws architecture-beta, C4 and erDiagram into the store (spec scenarios)", async () => {
      await import("@/features/elements/bootstrap");
      expect(
        (
          await importText(
            "mermaid",
            "architecture-beta\n  group vpc(cloud)[VPC]\n  service fn(logos:aws-lambda)[Handler] in vpc",
          )
        ).ok,
      ).toBe(true);
      await importText(
        "mermaid",
        'C4Container\n  Container(api, "API", "Go")\n  ContainerDb(db, "Orders", "PostgreSQL")\n  Rel(api, db, "reads", "SQL")',
      );
      await importText(
        "mermaid",
        "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER {\n    string id PK\n  }",
      );
      const snapshot = useDiagramStore.getState().diagrams[diagramId].snapshot;
      const all = Object.values(snapshot.components);
      const handler = all.find((c) => c.name === "Handler")!;
      expect(handler.type).toBe("aws-compute");
      expect(handler.parentId).toBe(all.find((c) => c.name === "VPC")!.id);
      const api = all.find((c) => c.name === "API");
      expect(api).toMatchObject({ type: "container", technology: "Go" });
      expect(Object.values(snapshot.connections)).toContainEqual(
        expect.objectContaining({ label: "reads", technology: "SQL", sourceId: api!.id }),
      );
      const order = all.find((c) => c.name === "ORDER");
      expect(order).toMatchObject({
        type: "db-table",
        columns: [expect.objectContaining({ name: "id", isPrimaryKey: true })],
      });
    });
  });
});
