import type { Paisa } from "@supershop/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MoneyInput } from "./money-input";

function Harness({
  initial = null,
  onChange = vi.fn(),
  onInputError = vi.fn(),
  allowNegative = false,
}: {
  initial?: Paisa | null;
  onChange?: (value: Paisa | null) => void;
  onInputError?: (message: string | null) => void;
  allowNegative?: boolean;
}) {
  const [value, setValue] = useState<Paisa | null>(initial);
  return (
    <MoneyInput
      aria-label="Amount"
      value={value}
      allowNegative={allowNegative}
      onInputError={onInputError}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("MoneyInput", () => {
  it("takes taka and gives paisa, showing lakh grouping after editing", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText("Amount");
    await userEvent.type(input, "125000.5");
    expect(onChange).toHaveBeenLastCalledWith(12_500_050);
    await userEvent.tab();
    expect(input).toHaveValue("1,25,000.50");
    expect(input).toHaveAttribute("inputmode", "decimal");
  });

  it("refuses more than two decimals instead of rounding", async () => {
    const onChange = vi.fn();
    const onInputError = vi.fn();
    render(<Harness onChange={onChange} onInputError={onInputError} />);
    await userEvent.type(screen.getByLabelText("Amount"), "10.999");
    expect(onChange).toHaveBeenLastCalledWith(1099);
    expect(onInputError).toHaveBeenLastCalledWith(expect.stringContaining("two decimals"));
  });

  it("refuses negative amounts unless allowed and clears to null", async () => {
    const onChange = vi.fn();
    const onInputError = vi.fn();
    render(<Harness initial={500 as Paisa} onChange={onChange} onInputError={onInputError} />);
    const input = screen.getByLabelText("Amount");
    await userEvent.clear(input);
    expect(onChange).toHaveBeenLastCalledWith(null);
    await userEvent.type(input, "-5");
    expect(onInputError).toHaveBeenLastCalledWith("The amount cannot be negative");
  });

  it("accepts negative amounts when asked", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} allowNegative />);
    await userEvent.type(screen.getByLabelText("Amount"), "-12.5");
    expect(onChange).toHaveBeenLastCalledWith(-1250);
  });

  it("replaces the amount when typing after Tab instead of appending to it", async () => {
    const onChange = vi.fn();
    render(<Harness initial={50_000 as Paisa} onChange={onChange} />);
    await userEvent.tab();
    await userEvent.keyboard("7");
    expect(onChange).toHaveBeenLastCalledWith(700);
  });
});
