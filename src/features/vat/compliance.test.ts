import { describe, expect, it } from "vitest";
import { documentHref, movementLabel } from "./compliance";

describe("VAT compliance screens", () => {
  it("links a register entry to its document", () => {
    expect(documentHref("Goods receipt", "g")).toBe("/purchasing/receipts/g");
    expect(documentHref("Sales return", "r")).toBe("/sales/returns/r");
    expect(documentHref("Branch transfer", "t")).toBe("/inventory/transfers/t");
    expect(documentHref("Something new", "x")).toBeNull();
  });
  it("names stock movements", () => {
    expect(movementLabel("sale_return")).toBe("Sale return");
    expect(movementLabel("transfer_in")).toBe("Transfer in");
    expect(movementLabel("opening_stock")).toBe("Opening stock");
  });
});
