import { describe, expect, it } from "vitest";
import "../bootstrap";
import { getElement } from "../element.registry";
import { codeElementHeightFor } from "@/features/diagram/model/code-element-size";
import { buildComponentForType } from "@/features/diagram/store/slices/components.slice";
import { sanitizeComponentType } from "@/features/diagram";
import { isCodeElementComponent } from "@/features/diagram/model/component.guards";
import { emptyNodeBuildContext } from "../node-build-context.fixture";

function newCodeElement() {
  const { component } = buildComponentForType(
    "c1",
    "code-element",
    "Repo",
    null,
    undefined,
    undefined,
  );
  if (!isCodeElementComponent(component)) throw new Error("not a code element");
  return component;
}

describe("code-element (C4 level 4)", () => {
  it("is registered and survives sanitizing", () => {
    expect(getElement("code-element")).toBeDefined();
    expect(sanitizeComponentType("code-element")).toBe("code-element");
  });

  it("is created as an empty class", () => {
    const comp = newCodeElement();
    expect(comp.codeKind).toBe("class");
    expect(comp.members).toEqual([]);
  });

  it("grows its painted height with the member count", () => {
    const comp = {
      ...newCodeElement(),
      members: [
        { id: "a", text: "+ a()" },
        { id: "b", text: "+ b()" },
      ],
    };
    const style = getElement("code-element")?.canvas.buildStyle?.(comp, emptyNodeBuildContext());
    expect(style?.height).toBe(codeElementHeightFor(2));
  });

  it("exports its members to draw.io as a UML box", () => {
    const comp = { ...newCodeElement(), members: [{ id: "a", text: "+ find(): List<T>" }] };
    const node = getElement("code-element")?.export.drawio?.toExportNode(comp, {
      id: "c1",
      parentId: null,
      x: 0,
      y: 0,
      width: 240,
      height: 72,
    });
    expect(node).toMatchObject({
      kind: "codeElement",
      codeKind: "class",
      members: ["+ find(): List<T>"],
    });
  });
});
