import type { MilliQty } from "@supershop/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { QtyInput } from "./qty-input";

function Harness({
  allowsFraction,
  unit,
  onChange = vi.fn(),
  onInputError = vi.fn(),
}: {
  allowsFraction: boolean;
  unit: string;
  onChange?: (value: MilliQty | null) => void;
  onInputError?: (message: string | null) => void;
}) {
  const [value, setValue] = useState<MilliQty | null>(null);
  return (
    <QtyInput
      aria-label="Quantity"
      unit={unit}
      allowsFraction={allowsFraction}
      value={value}
      onInputError={onInputError}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("QtyInput", () => {
  it("stores whole pieces as milli-units and refuses fractions", async () => {
    const onChange = vi.fn();
    const onInputError = vi.fn();
    render(
      <Harness allowsFraction={false} unit="pc" onChange={onChange} onInputError={onInputError} />,
    );
    const input = screen.getByLabelText("Quantity");
    await userEvent.type(input, "12");
    expect(onChange).toHaveBeenLastCalledWith(12_000);
    await userEvent.type(input, ".5");
    expect(onInputError).toHaveBeenLastCalledWith("Enter whole pc");
    expect(input).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByText("pc")).toBeInTheDocument();
  });

  it("accepts three decimals for weight and refuses a fourth", async () => {
    const onChange = vi.fn();
    const onInputError = vi.fn();
    render(<Harness allowsFraction unit="kg" onChange={onChange} onInputError={onInputError} />);
    const input = screen.getByLabelText("Quantity");
    await userEvent.type(input, "1.250");
    expect(onChange).toHaveBeenLastCalledWith(1250);
    await userEvent.tab();
    expect(input).toHaveValue("1.250");
    await userEvent.clear(input);
    await userEvent.type(input, "0.0005");
    expect(onInputError).toHaveBeenLastCalledWith(expect.stringContaining("three decimals"));
  });
});
