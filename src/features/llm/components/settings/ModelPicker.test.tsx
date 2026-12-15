import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ModelPicker } from "./ModelPicker";

const options = [{ id: "m1", label: "Model one", capabilities: {} }];

describe("ModelPicker", () => {
  it("waits for the key: a hint instead of the list, and a typed id still works", () => {
    const onChange = vi.fn();
    render(
      <ModelPicker
        value=""
        options={options}
        status="idle"
        fromEndpoint={false}
        awaitingKey
        onChange={onChange}
        onRefresh={() => {}}
      />,
    );
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByText(/key/i)).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "my-model" } });
    expect(onChange).toHaveBeenCalledWith("my-model", undefined);
  });

  it("lists the models once the key is there", () => {
    render(
      <ModelPicker
        value=""
        options={options}
        status="ready"
        fromEndpoint
        onChange={() => {}}
        onRefresh={() => {}}
      />,
    );
    expect(screen.getByRole("listbox")).toBeTruthy();
  });
});
