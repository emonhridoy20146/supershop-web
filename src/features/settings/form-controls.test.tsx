import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SelectControl } from "./form-controls";

const OPTIONS = [
  { value: "pathao", label: "Pathao" },
  { value: "ecourier", label: "eCourier" },
];

function select(value: string) {
  return (
    <SelectControl
      id="courier"
      ariaLabel="Courier"
      value={value}
      onChange={() => undefined}
      options={OPTIONS}
      placeholder="Choose the courier"
    />
  );
}

describe("SelectControl", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stays controlled from empty to chosen and back, showing the placeholder when empty", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { rerender } = render(select(""));
    expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent(
      "Choose the courier",
    );
    rerender(select("ecourier"));
    expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent("eCourier");
    rerender(select(""));
    expect(screen.getByRole("combobox", { name: "Courier" })).toHaveTextContent(
      "Choose the courier",
    );
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
