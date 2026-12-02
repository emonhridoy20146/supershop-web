import { describe, expect, it } from "vitest";
import {
  allocatedByVariant,
  approveDefaults,
  approveProblems,
  capacityValue,
  crossDockBody,
  driverText,
  type Allocation,
  pickProgress,
  previewDiscrepancies,
  receiveProblems,
  staffLabel,
} from "./distribution";

describe("replenishment approval (WMS-04)", () => {
  const lines = [
    { id: "a", requestedMilli: 10_000, warehouseAvailableMilli: 25_000 },
    { id: "b", requestedMilli: 10_000, warehouseAvailableMilli: 4_000 },
    { id: "c", requestedMilli: 5_000, warehouseAvailableMilli: 0 },
  ];

  it("offers what was asked, capped at what the warehouse has free", () => {
    expect(approveDefaults(lines)).toEqual({ a: 10_000, b: 4_000, c: 0 });
  });

  it("needs a quantity on every line and no more than is free", () => {
    expect(approveProblems(lines, { a: 10_000, b: 5_000, c: null })).toEqual({
      b: "More than the warehouse has free",
      c: "Enter a quantity (0 declines)",
    });
    expect(approveProblems(lines, { a: 0, b: 4_000, c: 0 })).toEqual({});
  });
});

describe("pick progress (WMS-05)", () => {
  it("counts scanned lines and the share of units picked", () => {
    const line = (pickedMilli: number | null) => ({ pickedMilli }) as never;
    expect(
      pickProgress({
        lines: [line(2_000), line(null), line(0)],
        totalMilli: 8_000,
        pickedMilli: 2_000,
      }),
    ).toEqual({ linesDone: 2, lineCount: 3, shareBp: 2_500 });
    expect(pickProgress({ lines: [], totalMilli: 0, pickedMilli: 0 }).shareBp).toBe(0);
  });
});

describe("shipments (WMS-06/07)", () => {
  it("names the driver, staff or hired", () => {
    expect(driverText(null)).toBe("No driver yet");
    expect(driverText({ user: { id: "u", name: "Rahim" }, name: null, phone: null } as never)).toBe(
      "Rahim",
    );
    expect(driverText({ user: null, name: "Karim", phone: "01712345678" })).toBe(
      "Karim (01712345678)",
    );
  });

  const lines = [
    { itemId: "a", dispatchedMilli: 10_000 },
    { itemId: "b", dispatchedMilli: 5_000 },
    { itemId: "c", dispatchedMilli: 2_000 },
  ];

  it("previews which lines become discrepancy claims", () => {
    expect(
      previewDiscrepancies(lines, {
        a: { receivedMilli: 10_000, damagedMilli: 0 },
        b: { receivedMilli: 4_000, damagedMilli: 0 },
        c: { receivedMilli: 2_000, damagedMilli: 1_000 },
      }),
    ).toEqual([
      { itemId: "b", differenceMilli: -1_000, damagedMilli: 0 },
      { itemId: "c", differenceMilli: 0, damagedMilli: 1_000 },
    ]);
  });

  it("refuses an over-count and damage beyond what arrived", () => {
    expect(
      receiveProblems(lines, {
        a: { receivedMilli: 11_000, damagedMilli: 0 },
        b: { receivedMilli: 1_000, damagedMilli: 2_000 },
        c: { receivedMilli: null, damagedMilli: 0 },
      }),
    ).toEqual({
      a: "More than was sent",
      b: "Damaged units are part of what arrived",
      c: "Enter what arrived",
    });
  });

  it("reads a vehicle's capacity in whole kilograms", () => {
    expect(capacityValue("")).toBeNull();
    expect(capacityValue(" 1500 ")).toBe(1500);
    expect(capacityValue("1.5")).toBeUndefined();
    expect(capacityValue("0")).toBeUndefined();
    expect(capacityValue("200000")).toBeUndefined();
  });
});

describe("cross-dock (WMS-08)", () => {
  const lines = [{ variantId: "rice" }, { variantId: "oil" }];
  const allocations: Allocation[] = [
    { key: "1", toBranchId: "b1", qty: { rice: 6_000, oil: null } },
    { key: "2", toBranchId: "b2", qty: { rice: 4_000, oil: 3_000 } },
    { key: "3", toBranchId: "", qty: { rice: 1_000 } },
    { key: "4", toBranchId: "b3", qty: { rice: 0 } },
  ];

  it("sends each chosen store only the products with a quantity", () => {
    expect(crossDockBody("gr", lines, allocations)).toEqual({
      goodsReceiptId: "gr",
      allocations: [
        { toBranchId: "b1", lines: [{ variantId: "rice", qtyMilli: 6_000 }] },
        {
          toBranchId: "b2",
          lines: [
            { variantId: "rice", qtyMilli: 4_000 },
            { variantId: "oil", qtyMilli: 3_000 },
          ],
        },
      ],
    });
  });

  it("adds up what leaves per product, to check against the receipt", () => {
    expect(allocatedByVariant(allocations)).toEqual({ rice: 11_000, oil: 3_000 });
  });
});

describe("picker and driver choices (WMS-05/06)", () => {
  it("shows the work already on someone", () => {
    expect(staffLabel({ name: "Rahim", openWork: 0 }, "pick lists")).toBe("Rahim");
    expect(staffLabel({ name: "Karim", openWork: 2 }, "trips")).toBe("Karim (2 trips open)");
  });
});
