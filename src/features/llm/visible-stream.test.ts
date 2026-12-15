import { describe, expect, it } from "vitest";
import { visibleStreamText } from "./visible-stream";

describe("visibleStreamText", () => {
  it("shows plain prose as it arrives", () => {
    expect(visibleStreamText("Claro, vou ajustar")).toBe("Claro, vou ajustar");
  });

  it("hides an envelope that starts the reply", () => {
    expect(visibleStreamText('{ "type": "ADD_NODE"')).toBe("");
    expect(visibleStreamText('  \n{"actions": []}')).toBe("");
  });

  it("keeps the sentence before an envelope and drops the envelope", () => {
    expect(visibleStreamText('Adicionei o nó.\n{ "actions": [ { "type": "ADD_NODE" }')).toBe(
      "Adicionei o nó.",
    );
  });

  it("drops a json code fence, whole or half typed", () => {
    expect(visibleStreamText('Pronto:\n```json\n{ "type": "ADD_NODE" }\n```')).toBe("Pronto:");
    expect(visibleStreamText("Pronto:\n```js")).toBe("Pronto:");
    expect(visibleStreamText("Pronto:\n``")).toBe("Pronto:");
  });

  it("keeps a code fence that is not JSON", () => {
    expect(visibleStreamText("Use:\n```sh\nnpm test\n```")).toBe("Use:\n```sh\nnpm test\n```");
  });

  it("does not cut prose that merely contains a brace", () => {
    expect(visibleStreamText("O objeto {a: 1} é pequeno")).toBe("O objeto {a: 1} é pequeno");
  });
});
