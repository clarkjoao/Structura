import type { Diagram, DiagramModel } from "@/features/diagram";
import { resolveCloudServiceId } from "@/features/diagram/model/cloud-service-id";
import { resolveConnectionSemantics } from "@/features/diagram/model/connection-defaults";

export interface ChatSuggestion {
  id: string;
  /** i18n key for the visible label */
  labelKey: string;
}

function nodeCountOf(diagram: Diagram | DiagramModel): number {
  return Object.values(diagram.snapshot.components).filter(
    (c) => !["panel", "note"].includes(c.type),
  ).length;
}

export function buildContextualSuggestions(
  diagram: Diagram | DiagramModel | null,
): ChatSuggestion[] {
  const empty = !diagram || nodeCountOf(diagram) === 0;
  // Nothing to explain or review yet: the first thing worth asking is to draw something.
  if (empty) {
    return [{ id: "draw", labelKey: "llmChat.suggestions.starters.draw" }];
  }
  const base: ChatSuggestion[] = [
    { id: "explain", labelKey: "llmChat.suggestions.contextual.explainThis" },
    { id: "review", labelKey: "llmChat.suggestions.contextual.reviewThis" },
    { id: "security", labelKey: "llmChat.suggestions.contextual.assessSecurity" },
  ];

  const components = Object.values(diagram.snapshot.components);
  const connections = Object.values(diagram.snapshot.connections);

  const hasAws = components.some(
    (c) => c.type.startsWith("aws-") || resolveCloudServiceId(c) !== undefined,
  );
  const hasSyncChain = connections.some((c) => {
    const { interaction, kind } = resolveConnectionSemantics(c);
    return interaction === "sync" && kind === "call";
  });
  const hasLambda = components.some((c) => resolveCloudServiceId(c) === "lambda");
  const hasRds = components.some((c) => resolveCloudServiceId(c) === "rds");
  const hasNoCache = !components.some((c) => resolveCloudServiceId(c) === "elasticache");
  const nodeCount = nodeCountOf(diagram);

  const contextual: ChatSuggestion[] = [];

  if (hasAws) {
    contextual.push({
      id: "well-architected",
      labelKey: "llmChat.suggestions.contextual.wellArchitected",
    });
  }
  if (hasSyncChain) {
    contextual.push({
      id: "spof",
      labelKey: "llmChat.suggestions.contextual.spof",
    });
  }
  if (hasLambda) {
    contextual.push({
      id: "lambda-patterns",
      labelKey: "llmChat.suggestions.contextual.lambdaPatterns",
    });
  }
  if (hasRds && hasNoCache) {
    contextual.push({
      id: "caching",
      labelKey: "llmChat.suggestions.contextual.dbCaching",
    });
  }
  if (nodeCount >= 5) {
    contextual.push({
      id: "blast-radius",
      labelKey: "llmChat.suggestions.contextual.blastRadius",
    });
  }
  if (nodeCount >= 8) {
    contextual.push({
      id: "observability",
      labelKey: "llmChat.suggestions.contextual.observability",
    });
  }

  return [...contextual.slice(0, 3), ...base].slice(0, 6);
}
