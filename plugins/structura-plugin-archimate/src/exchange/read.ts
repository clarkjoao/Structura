import type { LanguageProblem, LanguageProblemSeverity } from "../types/plugin.types";
import { fill, text } from "../text";
import { elementByXsi, RELATIONSHIP_TYPES } from "./elements";
import { child, childrenNamed, localName, parseXml, XmlError, type XmlNode } from "../xml";

/**
 * Reads an ArchiMate Model Exchange File (the Open Group's XML format, namespace
 * `http://www.opengroup.org/xsd/archimate/3.0/`): elements, relationships and views. It checks the
 * text is well-formed XML and a `model`, and what the plugin can draw; it does not validate against
 * the XSD, nor the relationship rules of the ArchiMate specification.
 */

export const ARCHIMATE_NAMESPACE = "http://www.opengroup.org/xsd/archimate/3.0/";

export const ARCHIMATE_PROBLEM_CODES = [
  "ARCHIMATE_XML_INVALID",
  "ARCHIMATE_NOT_A_MODEL",
  "ARCHIMATE_NO_ELEMENTS",
  "ARCHIMATE_MISSING_IDENTIFIER",
  "ARCHIMATE_DUPLICATE_ID",
  "ARCHIMATE_UNKNOWN_ELEMENT_TYPE",
  "ARCHIMATE_UNKNOWN_RELATIONSHIP_TYPE",
  "ARCHIMATE_DANGLING_RELATIONSHIP",
  "ARCHIMATE_JUNCTION_NOT_DRAWN",
  "ARCHIMATE_RELATIONSHIP_OF_RELATIONSHIP",
  "ARCHIMATE_VIEW_DRAWN",
] as const;
export type ArchimateProblemCode = (typeof ARCHIMATE_PROBLEM_CODES)[number];

const MESSAGES: Record<
  ArchimateProblemCode,
  { message: [string, string]; hint: [string, string] }
> = {
  ARCHIMATE_XML_INVALID: {
    message: [
      "The text is not well-formed XML: {reason}",
      "O texto não é um XML bem formado: {reason}",
    ],
    hint: [
      'Fix the XML at that line; every tag needs its closing tag and every attribute name="value".',
      'Corrija o XML nessa linha; toda tag precisa fechar e todo atributo ser nome="valor".',
    ],
  },
  ARCHIMATE_NOT_A_MODEL: {
    message: [
      "The root element is <{root}>, not <model>.",
      "O elemento raiz é <{root}>, não <model>.",
    ],
    hint: [
      `An exchange file starts with <model xmlns="${ARCHIMATE_NAMESPACE}" …>.`,
      `Um arquivo de troca começa com <model xmlns="${ARCHIMATE_NAMESPACE}" …>.`,
    ],
  },
  ARCHIMATE_NO_ELEMENTS: {
    message: ["The model has no elements.", "O modelo não tem elementos."],
    hint: [
      'Add <elements><element identifier="id-1" xsi:type="BusinessActor"><name>…</name></element></elements>.',
      'Adicione <elements><element identifier="id-1" xsi:type="BusinessActor"><name>…</name></element></elements>.',
    ],
  },
  ARCHIMATE_MISSING_IDENTIFIER: {
    message: ["<{tag}> has no identifier.", "<{tag}> não tem identifier."],
    hint: [
      "Every element, relationship and view needs a unique identifier (an XML name such as id-12).",
      "Todo elemento, relacionamento e visão precisa de um identifier único (um nome XML como id-12).",
    ],
  },
  ARCHIMATE_DUPLICATE_ID: {
    message: ["The identifier {id} is used twice.", "O identifier {id} aparece duas vezes."],
    hint: [
      "Give each element and relationship its own identifier.",
      "Dê um identifier próprio a cada elemento e relacionamento.",
    ],
  },
  ARCHIMATE_UNKNOWN_ELEMENT_TYPE: {
    message: [
      "{id} has the type {type}, which is not an ArchiMate element type this plugin knows.",
      "{id} tem o tipo {type}, que não é um tipo de elemento ArchiMate que o plugin conhece.",
    ],
    hint: [
      "Use an ArchiMate 3.2 element type, e.g. BusinessActor, ApplicationComponent, Node. The element is left out.",
      "Use um tipo de elemento ArchiMate 3.2, ex.: BusinessActor, ApplicationComponent, Node. O elemento fica de fora.",
    ],
  },
  ARCHIMATE_UNKNOWN_RELATIONSHIP_TYPE: {
    message: [
      "{id} has the type {type}, which is not an ArchiMate relationship.",
      "{id} tem o tipo {type}, que não é um relacionamento ArchiMate.",
    ],
    hint: [
      "Use one of: " + RELATIONSHIP_TYPES.join(", ") + ". It is drawn as an Association.",
      "Use um de: " + RELATIONSHIP_TYPES.join(", ") + ". Ele é desenhado como Association.",
    ],
  },
  ARCHIMATE_DANGLING_RELATIONSHIP: {
    message: [
      "The relationship {id} names {end}, which is not drawn.",
      "O relacionamento {id} cita {end}, que não é desenhado.",
    ],
    hint: [
      "Point source and target at the identifier of an element the model has. The relationship is left out.",
      "Aponte source e target para o identifier de um elemento do modelo. O relacionamento fica de fora.",
    ],
  },
  ARCHIMATE_JUNCTION_NOT_DRAWN: {
    message: ["The junction {id} is not drawn.", "A junção {id} não é desenhada."],
    hint: [
      "Junctions join relationships; relate the elements directly.",
      "Junções ligam relacionamentos; relacione os elementos diretamente.",
    ],
  },
  ARCHIMATE_RELATIONSHIP_OF_RELATIONSHIP: {
    message: [
      "The relationship {id} connects a relationship, which is not drawn.",
      "O relacionamento {id} liga um relacionamento, o que não é desenhado.",
    ],
    hint: ["Relate elements, not relationships.", "Relacione elementos, não relacionamentos."],
  },
  ARCHIMATE_VIEW_DRAWN: {
    message: [
      "Drew the view “{view}”; the model has {count} views.",
      "Desenhou a visão “{view}”; o modelo tem {count} visões.",
    ],
    hint: [
      "Only the first view is drawn; remove the others, or the <views> block, to draw every element.",
      "Só a primeira visão é desenhada; remova as outras, ou o bloco <views>, para desenhar todos os elementos.",
    ],
  },
};

export function problem(
  code: ArchimateProblemCode,
  severity: LanguageProblemSeverity,
  values: Record<string, string | number> = {},
  line?: number,
): LanguageProblem {
  const words = MESSAGES[code];
  return {
    code,
    severity,
    ...(line !== undefined ? { line } : {}),
    message: text(fill(words.message[0], values), fill(words.message[1], values)),
    hint: text(fill(words.hint[0], values), fill(words.hint[1], values)),
  };
}

export interface ArchiElement {
  id: string;
  /** The `xsi:type`, e.g. `BusinessActor`. */
  type: string;
  name: string;
  documentation?: string;
  line: number;
}
export interface ArchiRelationship {
  id: string;
  type: string;
  source: string;
  target: string;
  name?: string;
  line: number;
}
export interface ArchiView {
  id: string;
  name: string;
  /** The `elementRef` of every node, nested ones included. */
  elementRefs: string[];
  /** The `relationshipRef` of every connection. */
  relationshipRefs: string[];
}

export interface ArchimateRead {
  model: XmlNode | null;
  name: string;
  elements: ArchiElement[];
  relationships: ArchiRelationship[];
  views: ArchiView[];
  problems: LanguageProblem[];
}

const typeOf = (node: XmlNode): string => {
  const raw =
    node.attributes["xsi:type"] ??
    Object.entries(node.attributes).find(([k]) => localName(k) === "type")?.[1];
  return raw ? localName(raw) : "";
};

const nameOf = (node: XmlNode): string => child(node, "name")?.text.trim() ?? "";

function collectView(view: XmlNode): ArchiView {
  const elementRefs: string[] = [];
  const relationshipRefs: string[] = [];
  const walk = (node: XmlNode) => {
    for (const item of node.children) {
      const tag = localName(item.name);
      if (tag === "node") {
        if (item.attributes.elementRef) elementRefs.push(item.attributes.elementRef);
        walk(item);
      } else if (tag === "connection" && item.attributes.relationshipRef) {
        relationshipRefs.push(item.attributes.relationshipRef);
      }
    }
  };
  walk(view);
  return {
    id: view.attributes.identifier ?? "",
    name: nameOf(view),
    elementRefs,
    relationshipRefs,
  };
}

export function readArchimate(source: string): ArchimateRead {
  const empty = { model: null, name: "", elements: [], relationships: [], views: [] };
  let root: XmlNode;
  try {
    root = parseXml(source);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const line = error instanceof XmlError ? error.line : undefined;
    return { ...empty, problems: [problem("ARCHIMATE_XML_INVALID", "error", { reason }, line)] };
  }
  if (localName(root.name) !== "model") {
    return {
      ...empty,
      problems: [problem("ARCHIMATE_NOT_A_MODEL", "error", { root: root.name }, root.line)],
    };
  }

  const problems: LanguageProblem[] = [];
  const seen = new Set<string>();
  const elements: ArchiElement[] = [];
  for (const node of childrenNamed(child(root, "elements") ?? root, "element")) {
    const id = node.attributes.identifier;
    if (!id) {
      problems.push(
        problem("ARCHIMATE_MISSING_IDENTIFIER", "error", { tag: "element" }, node.line),
      );
      continue;
    }
    if (seen.has(id)) {
      problems.push(problem("ARCHIMATE_DUPLICATE_ID", "error", { id }, node.line));
      continue;
    }
    seen.add(id);
    const type = typeOf(node);
    if (/^(And|Or)?Junction$/.test(type)) {
      problems.push(problem("ARCHIMATE_JUNCTION_NOT_DRAWN", "info", { id }, node.line));
      continue;
    }
    if (!elementByXsi(type)) {
      problems.push(
        problem(
          "ARCHIMATE_UNKNOWN_ELEMENT_TYPE",
          "warning",
          { id, type: type || "(none)" },
          node.line,
        ),
      );
      continue;
    }
    const documentation = child(node, "documentation")?.text.trim();
    elements.push({
      id,
      type,
      name: nameOf(node) || id,
      ...(documentation ? { documentation } : {}),
      line: node.line,
    });
  }

  const relationships: ArchiRelationship[] = [];
  const known = new Set(elements.map((element) => element.id));
  const relationshipIds = new Set(
    childrenNamed(child(root, "relationships") ?? root, "relationship").flatMap((node) =>
      node.attributes.identifier ? [node.attributes.identifier] : [],
    ),
  );
  for (const node of childrenNamed(child(root, "relationships") ?? root, "relationship")) {
    const id = node.attributes.identifier;
    if (!id) {
      problems.push(
        problem("ARCHIMATE_MISSING_IDENTIFIER", "error", { tag: "relationship" }, node.line),
      );
      continue;
    }
    if (seen.has(id)) {
      problems.push(problem("ARCHIMATE_DUPLICATE_ID", "error", { id }, node.line));
      continue;
    }
    seen.add(id);
    const source = node.attributes.source ?? "";
    const target = node.attributes.target ?? "";
    const missing = [source, target].find((end) => !known.has(end));
    if (missing !== undefined) {
      // A relationship of a relationship is a known gap; anything else names nothing the model has.
      const code = relationshipIds.has(missing)
        ? "ARCHIMATE_RELATIONSHIP_OF_RELATIONSHIP"
        : "ARCHIMATE_DANGLING_RELATIONSHIP";
      problems.push(problem(code, "warning", { id, end: missing || "(none)" }, node.line));
      continue;
    }
    const type = typeOf(node);
    const name = nameOf(node);
    if (!(RELATIONSHIP_TYPES as readonly string[]).includes(type)) {
      problems.push(
        problem(
          "ARCHIMATE_UNKNOWN_RELATIONSHIP_TYPE",
          "warning",
          { id, type: type || "(none)" },
          node.line,
        ),
      );
    }
    relationships.push({
      id,
      type: (RELATIONSHIP_TYPES as readonly string[]).includes(type) ? type : "Association",
      source,
      target,
      ...(name ? { name } : {}),
      line: node.line,
    });
  }

  const diagrams = child(child(root, "views") ?? root, "diagrams");
  const views = diagrams ? childrenNamed(diagrams, "view").map(collectView) : [];
  if (elements.length === 0 && !problems.some((p) => p.severity === "error")) {
    problems.push(problem("ARCHIMATE_NO_ELEMENTS", "warning", {}, root.line));
  }
  return { model: root, name: nameOf(root), elements, relationships, views, problems };
}
