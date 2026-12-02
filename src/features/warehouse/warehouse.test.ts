import { describe, expect, it } from "vitest";
import { binFillBp, binPlace, layoutBody, layoutPreview } from "./api";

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
