import type { LanguageProblem, LanguageProblemSeverity } from "../types/plugin.types";
import { fill, text } from "../text";
import {
  NODE_TYPES,
  PROTOCOLS,
  asArray,
  asString,
  endsOf,
  isRecord,
  kindOf,
  type CalmDocument,
  type CalmFlow,
  type CalmNode,
  type CalmRelationship,
} from "./model";

/**
 * Reads CALM text into a document and the problems it has. Validation and import share this, so
 * they never disagree: an import warns about what validation reported. Problem codes are a public
 * contract (agents rely on them): add, never rename.
 */
export const CALM_PROBLEM_CODES = [
  "CALM_INVALID_JSON",
  "CALM_NOT_AN_OBJECT",
  "CALM_EMPTY",
  "CALM_NODE_FIELD",
  "CALM_DUPLICATE_ID",
  "CALM_RELATIONSHIP_TYPE",
  "CALM_UNKNOWN_NODE",
  "CALM_UNKNOWN_RELATIONSHIP",
  "CALM_CONTAINMENT_CYCLE",
  "CALM_MANY_CONTAINERS",
  "CALM_UNKNOWN_PROTOCOL",
  "CALM_UNKNOWN_NODE_TYPE",
  "CALM_OPTIONS_NOT_DRAWN",
  "CALM_FLOW_TRANSITIONS",
] as const;
export type CalmProblemCode = (typeof CALM_PROBLEM_CODES)[number];

interface Words {
  en: string;
  pt: string;
}

const MESSAGES: Record<CalmProblemCode, { message: Words; hint: Words }> = {
  CALM_INVALID_JSON: {
    message: { en: "Not valid JSON: {detail}", pt: "JSON inválido: {detail}" },
    hint: {
      en: "CALM is JSON. Fix the syntax at that point (a missing comma, quote or bracket).",
      pt: "CALM é JSON. Corrija a sintaxe nesse ponto (vírgula, aspas ou colchete faltando).",
    },
  },
  CALM_NOT_AN_OBJECT: {
    message: {
      en: "A CALM architecture is a JSON object",
      pt: "Uma arquitetura CALM é um objeto JSON",
    },
    hint: {
      en: 'Start with { "nodes": [ … ], "relationships": [ … ] }.',
      pt: 'Comece com { "nodes": [ … ], "relationships": [ … ] }.',
    },
  },
  CALM_EMPTY: {
    message: {
      en: "The architecture has no nodes and no relationships",
      pt: "A arquitetura não tem nós nem relacionamentos",
    },
    hint: {
      en: 'Add "nodes": [ { "unique-id", "node-type", "name", "description" } ].',
      pt: 'Adicione "nodes": [ { "unique-id", "node-type", "name", "description" } ].',
    },
  },
  CALM_NODE_FIELD: {
    message: {
      en: 'The {kind} {id} has no "{field}"',
      pt: 'O {kind} {id} não tem "{field}"',
    },
    hint: {
      en: "A node needs unique-id, node-type, name and description.",
      pt: "Um nó precisa de unique-id, node-type, name e description.",
    },
  },
  CALM_DUPLICATE_ID: {
    message: {
      en: "The unique-id {id} is used more than once",
      pt: "O unique-id {id} é usado mais de uma vez",
    },
    hint: {
      en: "unique-id is unique across nodes, relationships and flows.",
      pt: "unique-id é único entre nós, relacionamentos e fluxos.",
    },
  },
  CALM_RELATIONSHIP_TYPE: {
    message: {
      en: "The relationship {id} has no relationship-type of connects, interacts, deployed-in, composed-of or options",
      pt: "O relacionamento {id} não tem relationship-type connects, interacts, deployed-in, composed-of ou options",
    },
    hint: {
      en: 'Write "relationship-type": { "connects": { "source": { "node": "a" }, "destination": { "node": "b" } } }.',
      pt: 'Escreva "relationship-type": { "connects": { "source": { "node": "a" }, "destination": { "node": "b" } } }.',
    },
  },
  CALM_UNKNOWN_NODE: {
    message: {
      en: "The relationship {id} names {node}, which is not a node",
      pt: "O relacionamento {id} cita {node}, que não é um nó",
    },
    hint: {
      en: "Declare the node in nodes, or fix the id.",
      pt: "Declare o nó em nodes, ou corrija o id.",
    },
  },
  CALM_UNKNOWN_RELATIONSHIP: {
    message: {
      en: "The flow {flow} names the relationship {id}, which does not exist",
      pt: "O fluxo {flow} cita o relacionamento {id}, que não existe",
    },
    hint: {
      en: "Use the unique-id of a relationship in relationships.",
      pt: "Use o unique-id de um relacionamento em relationships.",
    },
  },
  CALM_CONTAINMENT_CYCLE: {
    message: {
      en: "{id} is contained in itself through deployed-in / composed-of",
      pt: "{id} contém a si mesmo por deployed-in / composed-of",
    },
    hint: {
      en: "A container does not sit inside what it holds: break the cycle.",
      pt: "Um contêiner não fica dentro do que contém: quebre o ciclo.",
    },
  },
  CALM_MANY_CONTAINERS: {
    message: {
      en: "{id} is in more than one container; it is drawn in the first ({container})",
      pt: "{id} está em mais de um contêiner; é desenhado no primeiro ({container})",
    },
    hint: {
      en: "A diagram nests an element once. Keep one deployed-in / composed-of for it.",
      pt: "Um diagrama aninha um elemento uma vez só. Mantenha um deployed-in / composed-of para ele.",
    },
  },
  CALM_UNKNOWN_PROTOCOL: {
    message: {
      en: "The protocol {protocol} is not one CALM defines",
      pt: "O protocolo {protocol} não é um que o CALM define",
    },
    hint: {
      en: "CALM protocols: HTTP, HTTPS, FTP, SFTP, JDBC, WebSocket, SocketIO, LDAP, AMQP, TLS, mTLS, TCP. It is kept as the connection's technology.",
      pt: "Protocolos do CALM: HTTP, HTTPS, FTP, SFTP, JDBC, WebSocket, SocketIO, LDAP, AMQP, TLS, mTLS, TCP. É mantido como tecnologia da conexão.",
    },
  },
  CALM_UNKNOWN_NODE_TYPE: {
    message: {
      en: "The node-type {type} is not one of CALM's; it is drawn as a container",
      pt: "O node-type {type} não é um dos do CALM; é desenhado como contêiner",
    },
    hint: {
      en: "CALM node types: actor, ecosystem, system, service, database, network, ldap, webclient, data-asset.",
      pt: "Tipos de nó do CALM: actor, ecosystem, system, service, database, network, ldap, webclient, data-asset.",
    },
  },
  CALM_OPTIONS_NOT_DRAWN: {
    message: {
      en: "The relationship {id} is an options decision; it is not drawn",
      pt: "O relacionamento {id} é uma decisão de options; não é desenhado",
    },
    hint: {
      en: "Draw each alternative as its own relationships.",
      pt: "Desenhe cada alternativa como seus próprios relacionamentos.",
    },
  },
  CALM_FLOW_TRANSITIONS: {
    message: {
      en: "The flow {flow} has no usable transition",
      pt: "O fluxo {flow} não tem nenhuma transição utilizável",
    },
    hint: {
      en: "A transition names a connecting relationship: relationship-unique-id, sequence-number, description.",
      pt: "Uma transição cita um relacionamento de conexão: relationship-unique-id, sequence-number, description.",
    },
  },
};

export function problem(
  code: CalmProblemCode,
  severity: LanguageProblemSeverity,
  values: Record<string, string | number> = {},
  line?: number,
  column?: number,
): LanguageProblem {
  const words = MESSAGES[code];
  return {
    code,
    severity,
    ...(line !== undefined ? { line } : {}),
    ...(column !== undefined ? { column } : {}),
    message: text(fill(words.message.en, values), fill(words.message.pt, values)),
    hint: text(fill(words.hint.en, values), fill(words.hint.pt, values)),
  };
}

/** 1-based line of the first `"unique-id": "<id>"` (or of `needle`), for locating a problem. */
export function lineOfId(source: string, id: string): number | undefined {
  const lines = source.split(/\r?\n/);
  const pattern = new RegExp(`"unique-id"\\s*:\\s*"${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`);
  const index = lines.findIndex((line) => pattern.test(line));
  return index >= 0 ? index + 1 : undefined;
}

/** Where the engine says the error is, when it does (older engines say `position N`). */
function reportedPosition(source: string, message: string): number | undefined {
  const position = /position (\d+)/.exec(message);
  return position ? Number(position[1]) : undefined;
}

/**
 * Without a position in the message (current Node does not give one), the first place the text
 * stops being the start of a JSON value: a prefix of valid JSON fails only by ending too soon.
 */
function firstBadOffset(source: string): number | undefined {
  const endsTooSoon = (prefix: string) => {
    try {
      JSON.parse(prefix);
      return false;
    } catch (error) {
      return /end of JSON|Unterminated|Unexpected end/i.test(
        error instanceof Error ? error.message : "",
      );
    }
  };
  let low = 0;
  let high = source.length;
  if (endsTooSoon(source)) return undefined;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (endsTooSoon(source.slice(0, mid))) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}

/** Line and column of a JSON.parse error. */
function jsonErrorAt(source: string, message: string): { line?: number; column?: number } {
  const lineColumn = /line (\d+) column (\d+)/.exec(message);
  if (lineColumn) return { line: Number(lineColumn[1]), column: Number(lineColumn[2]) };
  const offset = reportedPosition(source, message) ?? firstBadOffset(source);
  if (offset === undefined) return {};
  const lines = source.slice(0, offset).split(/\r?\n/);
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

export interface CalmRead {
  doc: CalmDocument | null;
  nodes: CalmNode[];
  relationships: CalmRelationship[];
  flows: CalmFlow[];
  problems: LanguageProblem[];
}

const idOf = (item: { "unique-id"?: unknown }) => asString(item["unique-id"]);

export function readCalm(source: string): CalmRead {
  const empty = { doc: null, nodes: [], relationships: [], flows: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const at = jsonErrorAt(source, detail);
    return {
      ...empty,
      problems: [problem("CALM_INVALID_JSON", "error", { detail }, at.line, at.column)],
    };
  }
  if (!isRecord(parsed)) {
    return { ...empty, problems: [problem("CALM_NOT_AN_OBJECT", "error", {}, 1)] };
  }
  const doc = parsed as CalmDocument;
  const nodes = asArray(doc.nodes).filter(isRecord) as CalmNode[];
  const relationships = asArray(doc.relationships).filter(isRecord) as CalmRelationship[];
  const flows = asArray(doc.flows).filter(isRecord) as CalmFlow[];
  const problems: LanguageProblem[] = [];

  if (nodes.length === 0 && relationships.length === 0) {
    problems.push(problem("CALM_EMPTY", "error", {}, 1));
    return { doc, nodes, relationships, flows, problems };
  }

  const seen = new Set<string>();
  const duplicate = (id: string) => {
    if (seen.has(id))
      problems.push(problem("CALM_DUPLICATE_ID", "error", { id }, lineOfId(source, id)));
    seen.add(id);
  };

  const nodeIds = new Set<string>();
  nodes.forEach((node, index) => {
    const id = idOf(node);
    const label = id ?? `#${index + 1}`;
    const line = id ? lineOfId(source, id) : undefined;
    if (id) {
      duplicate(id);
      nodeIds.add(id);
    } else
      problems.push(
        problem("CALM_NODE_FIELD", "error", { kind: "node", id: label, field: "unique-id" }),
      );
    const type = asString(node["node-type"]);
    if (!type)
      problems.push(
        problem("CALM_NODE_FIELD", "error", { kind: "node", id: label, field: "node-type" }, line),
      );
    else if (!(NODE_TYPES as readonly string[]).includes(type)) {
      problems.push(problem("CALM_UNKNOWN_NODE_TYPE", "info", { type }, line));
    }
    if (!asString(node.name))
      problems.push(
        problem("CALM_NODE_FIELD", "error", { kind: "node", id: label, field: "name" }, line),
      );
    if (!asString(node.description)) {
      problems.push(
        problem(
          "CALM_NODE_FIELD",
          "warning",
          { kind: "node", id: label, field: "description" },
          line,
        ),
      );
    }
  });

  const relationshipIds = new Set<string>();
  const connecting = new Set<string>();
  const parentOf = new Map<string, string>();
  relationships.forEach((relationship, index) => {
    const id = idOf(relationship);
    const label = id ?? `#${index + 1}`;
    const line = id ? lineOfId(source, id) : undefined;
    if (id) {
      duplicate(id);
      relationshipIds.add(id);
    } else {
      problems.push(
        problem("CALM_NODE_FIELD", "error", {
          kind: "relationship",
          id: label,
          field: "unique-id",
        }),
      );
    }
    const kind = kindOf(relationship);
    const ends = endsOf(relationship);
    if (!kind || !ends) {
      problems.push(problem("CALM_RELATIONSHIP_TYPE", "error", { id: label }, line));
      return;
    }
    if (kind === "options") {
      problems.push(problem("CALM_OPTIONS_NOT_DRAWN", "info", { id: label }, line));
      return;
    }
    if (kind === "connects" || kind === "interacts") {
      if (id) connecting.add(id);
      const protocol = asString(relationship.protocol);
      if (protocol && !(PROTOCOLS as readonly string[]).includes(protocol)) {
        problems.push(problem("CALM_UNKNOWN_PROTOCOL", "warning", { protocol }, line));
      }
    }
    for (const node of [...(ends.from ? [ends.from] : []), ...ends.to]) {
      if (!nodeIds.has(node))
        problems.push(problem("CALM_UNKNOWN_NODE", "error", { id: label, node }, line));
    }
    if (kind === "deployed-in" || kind === "composed-of") {
      for (const child of ends.to) {
        const existing = parentOf.get(child);
        if (existing && existing !== ends.from) {
          problems.push(
            problem("CALM_MANY_CONTAINERS", "warning", { id: child, container: existing }, line),
          );
        } else if (ends.from) parentOf.set(child, ends.from);
      }
    }
  });

  // A container chain that returns to its start.
  for (const start of parentOf.keys()) {
    const visited = new Set<string>();
    let at: string | undefined = start;
    while (at && !visited.has(at)) {
      visited.add(at);
      at = parentOf.get(at);
    }
    if (at === start) {
      problems.push(
        problem("CALM_CONTAINMENT_CYCLE", "error", { id: start }, lineOfId(source, start)),
      );
      break;
    }
  }

  flows.forEach((flow, index) => {
    const flowId = idOf(flow);
    if (flowId) duplicate(flowId);
    const name = asString(flow.name) ?? flowId ?? `#${index + 1}`;
    const line = flowId ? lineOfId(source, flowId) : undefined;
    let usable = 0;
    for (const transition of asArray(flow.transitions)) {
      if (!isRecord(transition)) continue;
      const id = asString(transition["relationship-unique-id"]);
      if (id && connecting.has(id)) usable += 1;
      else if (id && !relationshipIds.has(id)) {
        problems.push(
          problem(
            "CALM_UNKNOWN_RELATIONSHIP",
            "error",
            { flow: name, id },
            lineOfId(source, id) ?? line,
          ),
        );
      }
    }
    if (usable === 0)
      problems.push(problem("CALM_FLOW_TRANSITIONS", "warning", { flow: name }, line));
  });

  return { doc, nodes, relationships, flows, problems };
}
