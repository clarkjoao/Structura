import { describe, expect, it } from "vitest";
import "@/features/elements/bootstrap";
import { adrFileName, adrToMarkdown, describeAdrLink } from "../../utils/adr-markdown";
import { buildPersistStoragePayload, mergePersistedState } from "../persist.config";
import { createTestDiagramStore } from "../test-utils";

describe("adrs slice", () => {
  it("numbers records in sequence and never reuses a number after a delete", () => {
    const store = createTestDiagramStore();
    const a = store.getState().addAdr({ title: "A" });
    const b = store.getState().addAdr({ title: "B" });
    expect([a.number, b.number]).toEqual([1, 2]);
    store.getState().deleteAdr(b.id);
    expect(store.getState().addAdr({ title: "C" }).number).toBe(2);
    store.getState().deleteAdr(a.id);
    expect(store.getState().addAdr().number).toBe(3);
  });

  it("defaults to proposed, edits fields, ignores an invalid status and unknown ids", () => {
    const store = createTestDiagramStore();
    const adr = store.getState().addAdr();
    expect(adr.status).toBe("proposed");
    store.getState().updateAdr(adr.id, { title: "Use Kafka", status: "accepted" });
    // @ts-expect-error a status outside the union is dropped at runtime
    store.getState().updateAdr(adr.id, { status: "bogus" });
    store.getState().updateAdr("missing", { title: "x" });
    const stored = store.getState().adrs[adr.id];
    expect(stored).toMatchObject({ title: "Use Kafka", status: "accepted" });
    expect(Object.keys(store.getState().adrs)).toEqual([adr.id]);
  });

  it("dedupes links and keeps them when the diagram or component is deleted", () => {
    const store = createTestDiagramStore();
    const diagramId = store.getState().addDiagram("System", "container").id;
    const adr = store.getState().addAdr({
      links: [{ diagramId }, { diagramId }, { diagramId, componentId: "gone" }],
    });
    expect(store.getState().adrs[adr.id].links).toHaveLength(2);
    store.getState().deleteDiagram(diagramId);
    expect(store.getState().adrs[adr.id].links).toHaveLength(2);
    const md = adrToMarkdown(store.getState().adrs[adr.id], store.getState().diagrams);
    expect(md).toContain("(deleted)");
  });

  it("is persisted and migrated in from an older workspace", () => {
    const store = createTestDiagramStore();
    const adr = store.getState().addAdr({ title: "Persist me" });
    const payload = buildPersistStoragePayload(store.getState());
    expect(payload.state.adrs[adr.id].title).toBe("Persist me");

    const fresh = createTestDiagramStore().getState();
    const { adrs: _omitted, ...legacy } = payload.state;
    expect(mergePersistedState(legacy, fresh).adrs).toEqual({});
    expect(mergePersistedState(payload.state, fresh).adrs[adr.id].title).toBe("Persist me");
  });
});

describe("MADR export", () => {
  it("renders the MADR sections, status, date and linked names", () => {
    const store = createTestDiagramStore();
    const adr = store.getState().addAdr({
      title: "Use event sourcing",
      status: "accepted",
      context: "Need an audit trail.",
      decision: "Store events.",
      consequences: "More storage.",
    });
    const md = adrToMarkdown(store.getState().adrs[adr.id], {});
    expect(md).toContain("# ADR-0001: Use event sourcing");
    expect(md).toContain("* Status: accepted");
    expect(md).toMatch(/\* Date: \d{4}-\d{2}-\d{2}/);
    expect(md).toContain("## Context and Problem Statement\n\nNeed an audit trail.");
    expect(md).toContain("## Decision Outcome\n\nStore events.");
    expect(md).toContain("### Consequences\n\nMore storage.");
    expect(md).not.toContain("Related");
  });

  it("slugs the file name and describes links to missing diagrams", () => {
    const store = createTestDiagramStore();
    const adr = store.getState().addAdr({ title: "Usar Mensageria — Kafka!" });
    expect(adrFileName(store.getState().adrs[adr.id])).toBe("0001-usar-mensageria-kafka.md");
    expect(adrFileName({ ...adr, title: "  " })).toBe("0001-decision.md");
    expect(describeAdrLink({ diagramId: "d9" }, {}, "deleted")).toBe("d9 (deleted)");
  });
});
