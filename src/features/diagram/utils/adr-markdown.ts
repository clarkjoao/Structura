import type { AdrLink, AdrRecord } from "../model/adr.types";
import type { Diagram } from "../model/diagram.types";

/** Words the export needs that depend on the UI language; the caller passes translations. */
export interface AdrMarkdownLabels {
  untitled: string;
  /** Shown for a link whose diagram or component no longer exists. */
  missing: string;
  status: string;
  date: string;
  related: string;
  context: string;
  decision: string;
  consequences: string;
}

export const ADR_MARKDOWN_LABELS_EN: AdrMarkdownLabels = {
  untitled: "Untitled decision",
  missing: "deleted",
  status: "Status",
  date: "Date",
  related: "Related",
  context: "Context and Problem Statement",
  decision: "Decision Outcome",
  consequences: "Consequences",
};

export function formatAdrNumber(number: number): string {
  return `ADR-${String(number).padStart(4, "0")}`;
}

/** Human label of a link, tolerating a diagram or component that was deleted since. */
export function describeAdrLink(
  link: AdrLink,
  diagrams: Record<string, Diagram>,
  missingLabel: string,
): string {
  const diagram = diagrams[link.diagramId];
  if (!diagram) return `${link.componentId ?? link.diagramId} (${missingLabel})`;
  if (!link.componentId) return diagram.name;
  const component = diagram.snapshot?.components?.[link.componentId];
  const name = component?.name?.trim() || link.componentId;
  return component ? `${name} (${diagram.name})` : `${name} (${diagram.name}, ${missingLabel})`;
}

function section(heading: string, body: string): string {
  return `## ${heading}\n\n${body.trim() || "-"}\n`;
}

/** One record as a MADR document. */
export function adrToMarkdown(
  adr: AdrRecord,
  diagrams: Record<string, Diagram>,
  labels: AdrMarkdownLabels = ADR_MARKDOWN_LABELS_EN,
): string {
  const title = adr.title.trim() || labels.untitled;
  const date = new Date(adr.updatedAt).toISOString().slice(0, 10);
  const header = [`# ${formatAdrNumber(adr.number)}: ${title}`, ""];
  header.push(`* ${labels.status}: ${adr.status}`);
  header.push(`* ${labels.date}: ${date}`);
  if (adr.links.length > 0) {
    const related = adr.links.map((l) => describeAdrLink(l, diagrams, labels.missing));
    header.push(`* ${labels.related}: ${related.join("; ")}`);
  }
  return [
    header.join("\n"),
    "",
    section(labels.context, adr.context),
    section(labels.decision, adr.decision),
    `### ${labels.consequences}\n\n${adr.consequences.trim() || "-"}\n`,
  ].join("\n");
}

/** `0003-use-event-sourcing.md` */
export function adrFileName(adr: AdrRecord): string {
  const slug = adr.title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `${String(adr.number).padStart(4, "0")}-${slug || "decision"}.md`;
}
