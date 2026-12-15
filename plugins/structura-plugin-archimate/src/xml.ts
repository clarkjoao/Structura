/**
 * A small XML reader for the ArchiMate exchange files: elements, attributes, text, CDATA,
 * comments, the XML declaration and the five entities (and numeric references). Not a validating
 * parser (no DTD, no schema): it says where the text stops being well formed, and with a line.
 */

export interface XmlNode {
  /** The qualified name as written (`xsi:type` stays `xsi:type`; a prefix on a tag is kept). */
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
  /** 1-based line of the opening `<`. */
  line: number;
}

export class XmlError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
  }
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decode(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith("#x")) return String.fromCodePoint(parseInt(body.slice(2), 16));
    if (body.startsWith("#")) return String.fromCodePoint(parseInt(body.slice(1), 10));
    return ENTITIES[body] ?? whole;
  });
}

/** The local part of a qualified name: `archimate:Element` → `Element`. */
export const localName = (name: string): string => name.slice(name.indexOf(":") + 1);

export function parseXml(source: string): XmlNode {
  let at = 0;
  let line = 1;
  const root: XmlNode = { name: "#document", attributes: {}, children: [], text: "", line: 1 };
  const stack: XmlNode[] = [root];

  const advance = (to: number) => {
    for (let i = at; i < to; i += 1) if (source[i] === "\n") line += 1;
    at = to;
  };
  const fail = (message: string): never => {
    throw new XmlError(message, line);
  };

  while (at < source.length) {
    const lt = source.indexOf("<", at);
    const top = stack[stack.length - 1];
    if (lt < 0) {
      top.text += decode(source.slice(at));
      advance(source.length);
      break;
    }
    if (lt > at) {
      top.text += decode(source.slice(at, lt));
      advance(lt);
    }
    if (source.startsWith("<!--", at)) {
      const end = source.indexOf("-->", at + 4);
      if (end < 0) fail("A comment is never closed.");
      advance(end + 3);
    } else if (source.startsWith("<![CDATA[", at)) {
      const end = source.indexOf("]]>", at + 9);
      if (end < 0) fail("A CDATA section is never closed.");
      top.text += source.slice(at + 9, end);
      advance(end + 3);
    } else if (source.startsWith("<?", at)) {
      const end = source.indexOf("?>", at + 2);
      if (end < 0) fail("A processing instruction is never closed.");
      advance(end + 2);
    } else if (source.startsWith("<!", at)) {
      const end = source.indexOf(">", at + 2);
      if (end < 0) fail("A declaration is never closed.");
      advance(end + 1);
    } else if (source.startsWith("</", at)) {
      const end = source.indexOf(">", at + 2);
      if (end < 0) fail("A closing tag is never closed.");
      const name = source.slice(at + 2, end).trim();
      const open = stack.pop();
      if (!open || open === root || open.name !== name) {
        fail(`</${name}> does not close ${open && open !== root ? `<${open.name}>` : "anything"}.`);
      }
      advance(end + 1);
    } else {
      const tag = /^<([^\s/>]+)/.exec(source.slice(at, at + 400));
      if (!tag) fail("A tag has no name.");
      const startLine = line;
      let cursor = at + tag![0].length;
      const attributes: Record<string, string> = {};
      let selfClosing = false;
      for (;;) {
        while (/\s/.test(source[cursor] ?? "")) cursor += 1;
        if (cursor >= source.length) {
          advance(source.length);
          fail(`<${tag![1]}> is never closed.`);
        }
        if (source[cursor] === ">") {
          cursor += 1;
          break;
        }
        if (source.startsWith("/>", cursor)) {
          selfClosing = true;
          cursor += 2;
          break;
        }
        const attribute = /^([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/.exec(
          source.slice(cursor, cursor + 4000),
        );
        if (!attribute) {
          advance(cursor);
          fail(`An attribute of <${tag![1]}> is not name="value".`);
        }
        attributes[attribute![1]] = decode(attribute![3] ?? attribute![4] ?? "");
        cursor += attribute![0].length;
      }
      const node: XmlNode = {
        name: tag![1],
        attributes,
        children: [],
        text: "",
        line: startLine,
      };
      top.children.push(node);
      advance(cursor);
      if (!selfClosing) stack.push(node);
    }
  }
  if (stack.length > 1) {
    const open = stack[stack.length - 1];
    throw new XmlError(`<${open.name}> is never closed.`, open.line);
  }
  const first = root.children[0];
  if (!first) throw new XmlError("The text has no XML element.", 1);
  if (root.children.length > 1)
    throw new XmlError("More than one root element.", root.children[1].line);
  return first;
}

/** The first child with this local name. */
export const child = (node: XmlNode, name: string): XmlNode | undefined =>
  node.children.find((c) => localName(c.name) === name);

export const childrenNamed = (node: XmlNode, name: string): XmlNode[] =>
  node.children.filter((c) => localName(c.name) === name);

export const escapeXml = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
