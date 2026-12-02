import { describe, expect, it } from "vitest";
import {
  binFillBp,
  binPlace,
  layoutBody,
  layoutPreview,
  putawaySource,
  qualityStatus,
  untaskedMilli,
  suggestionText,
  zoneRuleProblems,
  zoneRulesBody,
} from "./api";

describe("bins (WMS-02)", () => {
  it("says where a bin is", () => {
    expect(binPlace({ zone: "A", aisle: "01", rack: "02", shelf: "3" })).toBe(
      "Zone A · Aisle 01 · Rack 02 · Shelf 3",
    );
    expect(binPlace({ zone: "COLD", aisle: null, rack: null, shelf: null })).toBe("Zone COLD");
  });

  it("gives how full a limited bin is, capped at 100 %", () => {
    expect(binFillBp({ capacityMilli: 40_000, usedMilli: 10_000 })).toBe(2_500);
    expect(binFillBp({ capacityMilli: 10_000, usedMilli: 12_000 })).toBe(10_000);
    expect(binFillBp({ capacityMilli: null, usedMilli: 12_000 })).toBeNull();
  });

  it("previews a zone layout before it is made", () => {
    expect(
      layoutPreview({
        zone: "A",
        aisles: { from: 1, to: 2 },
        racks: { from: 1, to: 4 },
        shelves: { from: 1, to: 3 },
      }),
    ).toEqual({ count: 24, first: "A-01-01-1", last: "A-02-04-3" });
    expect(
      layoutPreview({
        zone: "A",
        aisles: { from: 3, to: 2 },
        racks: { from: 1, to: 1 },
        shelves: { from: 1, to: 1 },
      }),
    ).toBeNull();
  });

  it("turns the layout form into the API body", () => {
    const form = {
      locationId: "l1",
      zone: " b2 ",
      aisles: ["1", "2"] as [string, string],
      racks: ["1", "1"] as [string, string],
      shelves: ["1", "4"] as [string, string],
      capacityMilli: null,
      isPickable: true,
    };
    expect(layoutBody(form)).toEqual({
      locationId: "l1",
      zone: "B2",
      aisles: { from: 1, to: 2 },
      racks: { from: 1, to: 1 },
      shelves: { from: 1, to: 4 },
      capacityMilli: null,
      isPickable: true,
    });
    expect(layoutBody({ ...form, aisles: ["0", "2"] })).toBeNull();
    expect(layoutBody({ ...form, shelves: ["x", "2"] })).toBeNull();
    expect(layoutBody({ ...form, locationId: "" })).toBeNull();
  });
});

describe("put-away (WMS-03)", () => {
  it("says where a task's goods came from", () => {
    expect(
      putawaySource({ goodsReceipt: { id: "g", number: "GRN-0007", lineNo: 2 }, refType: null }),
    ).toBe("Receipt GRN-0007, line 2");
    expect(putawaySource({ goodsReceipt: null, refType: "quality_release" })).toBe(
      "Released from quarantine",
    );
    expect(putawaySource({ goodsReceipt: null, refType: "manual" })).toBe("Found at the dock");
  });

  it("explains the suggested bin and its room", () => {
    const bin = { id: "b", code: "A-01-02-3", zone: "A" };
    expect(
      suggestionText({
        suggestedBin: { ...bin, freeMilli: 40_000 },
        suggestionReason: "same_product",
      }),
    ).toBe("A-01-02-3, already holds this product (room for 40)");
    expect(
      suggestionText({ suggestedBin: { ...bin, freeMilli: null }, suggestionReason: "empty_bin" }),
    ).toBe("A-01-02-3, an empty bin with room");
    expect(suggestionText({ suggestedBin: null, suggestionReason: null })).toBeNull();
  });

  it("sends only filled zone rows, in capitals", () => {
    expect(
      zoneRulesBody([
        { categoryId: "c1", zone: " cold " },
        { categoryId: "", zone: "" },
      ]),
    ).toEqual({ rules: [{ categoryId: "c1", zone: "COLD" }] });
  });

  it("flags a repeated category and a bad zone code", () => {
    expect(
      zoneRuleProblems([
        { categoryId: "c1", zone: "A" },
        { categoryId: "c1", zone: "B" },
        { categoryId: "c2", zone: "TOO-LONG" },
        { categoryId: "", zone: "C" },
        { categoryId: "", zone: "" },
      ]),
    ).toEqual({
      1: "This category already has a zone",
      2: "Zone: 1–6 letters or digits",
      3: "Choose the category",
    });
  });
});

describe("quality checks (WMS-09)", () => {
  it("names a check's state, quarantines by whether and where they were released", () => {
    const base = { releasedAt: null, releasedTo: null };
    expect(qualityStatus({ ...base, result: "accept" }).label).toBe("Accepted");
    expect(qualityStatus({ ...base, result: "reject" }).label).toBe("Rejected");
    expect(qualityStatus({ ...base, result: "quarantine" })).toEqual({
      status: "locked",
      label: "In quarantine",
    });
    expect(
      qualityStatus({
        result: "quarantine",
        releasedAt: "2026-12-02T10:00:00Z",
        releasedTo: "stock",
      }).label,
    ).toBe("Released to stock");
    expect(
      qualityStatus({
        result: "quarantine",
        releasedAt: "2026-12-02T10:00:00Z",
        releasedTo: "damaged",
      }).label,
    ).toBe("Released to damaged");
  });
});

describe("manual put-away cap (WMS-03)", () => {
  it("offers only dock units no open task has promised", () => {
    expect(untaskedMilli({ unbinnedMilli: 7_000, openTaskMilli: 6_000 })).toBe(1_000);
    expect(untaskedMilli({ unbinnedMilli: 7_000, openTaskMilli: 9_000 })).toBe(0);
    expect(untaskedMilli({ unbinnedMilli: 7_000 })).toBe(7_000);
  });
});
