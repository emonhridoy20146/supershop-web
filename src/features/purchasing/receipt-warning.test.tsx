import { render, screen } from "@testing-library/react";
import type { GoodsReceiptWarningDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { WarningDetail } from "./receipt-warning";

const costChange = (changeBp: number): GoodsReceiptWarningDto => ({
  lineNo: 2,
  variantId: "v-1",
  kind: "cost_change",
  message: "The unit cost changed",
  oldCostPaisa: 10_000,
  newCostPaisa: 9_550,
  changeBp,
});

describe("goods receipt warnings", () => {
  it("shows a cost that went down with its minus sign", () => {
    render(
      <ul>
        <WarningDetail warning={costChange(-450)} />
      </ul>,
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("−4.5%");
  });

  it("shows a cost that went up with its plus sign", () => {
    render(
      <ul>
        <WarningDetail warning={costChange(450)} />
      </ul>,
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("+4.5%");
  });
});
