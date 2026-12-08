import { describe, expect, it } from "vitest";
import {
  batchTitle,
  mismatchOf,
  planBody,
  planProblems,
  scanCheck,
  scanCodes,
  suggestedOrderIds,
  toggleOrder,
  tripHref,
} from "./model";

const MAX = 2;

const stop = (id: string, number: string, status = "packed") => ({
  position: 1,
  order: {
    id,
    number,
    status: status as "packed",
    contactName: "A",
    address: null,
    bay: null,
    codDuePaisa: 0,
    totalPaisa: 0,
  },
  location: null,
  legM: null,
});

describe("the handover scan", () => {
  it("reads codes once each, upper case", () => {
    expect(scanCodes("on-1, ON-2\nON-1  ")).toEqual(["ON-1", "ON-2"]);
    expect(scanCodes("  ")).toEqual([]);
  });
  it("finds bags not scanned and codes not on the trip", () => {
    const trip = { stops: [stop("a", "ON-1"), stop("b", "ON-2"), stop("c", "ON-3", "delivered")] };
    expect(scanCheck(trip, ["ON-1", "ON-9"])).toEqual({ missing: ["ON-2"], unknown: ["ON-9"] });
    expect(scanCheck(trip, ["ON-1", "B"])).toEqual({ missing: [], unknown: [] });
  });
  it("reads the API's mismatch details", () => {
    expect(mismatchOf({ missing: ["ON-2"], unknown: [1] })).toEqual({
      missing: ["ON-2"],
      unknown: [],
    });
    expect(mismatchOf({ notPacked: ["ON-2"] })).toBeNull();
    expect(mismatchOf(null)).toBeNull();
  });
});

describe("planning a trip", () => {
  it("needs a rider and up to the limit of orders", () => {
    expect(planProblems({ riderId: "", orderIds: [] }, MAX)).toEqual({
      rider: "Choose the rider",
      orders: "Tick the orders for this trip",
    });
    expect(planProblems({ riderId: "r", orderIds: ["a", "b", "c"] }, MAX)).toEqual({
      orders: "A trip carries at most 2 orders",
    });
    expect(planProblems({ riderId: "r", orderIds: ["a"] }, MAX)).toEqual({});
  });
  it("ticks orders once and builds the body", () => {
    expect(toggleOrder(["a"], "a", true)).toEqual(["a"]);
    expect(toggleOrder(["a"], "b", true)).toEqual(["a", "b"]);
    expect(toggleOrder(["a", "b"], "a", false)).toEqual(["b"]);
    expect(planBody("t", "br", { riderId: "r", orderIds: ["a"] })).toEqual({
      id: "t",
      branchId: "br",
      riderId: "r",
      orderIds: ["a"],
    });
  });
  it("lists the suggested orders and names the batches", () => {
    const north = {
      zone: { id: "z", name: "North" },
      slotDate: "2026-12-09",
      orderIds: ["a", "b"],
      totalM: 1,
    };
    const loose = { zone: null, slotDate: null, orderIds: ["b", "c"], totalM: null };
    expect(suggestedOrderIds({ batches: [north, loose] })).toEqual(["a", "b", "c"]);
    expect(batchTitle(north, () => "9 Dec")).toBe("North · 9 Dec");
    expect(batchTitle(loose, () => "")).toBe("No zone");
    expect(tripHref("x y")).toBe("/online-orders/trips/x%20y");
  });
});
