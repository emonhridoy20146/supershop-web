import { DEFAULT_DARK_STORE_SLA } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  bayProblem,
  bayValue,
  pickable,
  pickOrderIds,
  pickPathHref,
  secondsLeftNow,
  slotMoves,
  timerText,
  timerTone,
  todayText,
} from "./model";

const READ_AT = "2026-12-08T10:00:00.000Z";
const TEN_SECONDS_LATER = new Date("2026-12-08T10:00:10.000Z");
const LEFT = 245;
const LATE = -90;
const LONG = 7_800;
const HURRY = 100;
const PLENTY = 400;
const TOO_MANY = 13;
const MAX = 12;
const ELAPSED = 10;
const ON_TIME = 12;
const LATE_COUNT = 2;
const SECOND_RANK = 2;

describe("the board's clocks", () => {
  it("counts down from when the board was read", () => {
    expect(secondsLeftNow({ secondsLeft: LEFT }, READ_AT, TEN_SECONDS_LATER)).toBe(LEFT - ELAPSED);
  });
  it("says the time left or how late", () => {
    expect(timerText(LEFT)).toBe("4:05 left");
    expect(timerText(LATE)).toBe("1:30 late");
    expect(timerText(LONG)).toBe("2 h 10 min left");
  });
  it("is red when late and amber under a quarter of the stage", () => {
    expect(timerTone(-1, "pick", DEFAULT_DARK_STORE_SLA)).toBe("destructive");
    expect(timerTone(HURRY, "pick", DEFAULT_DARK_STORE_SLA)).toBe("warning");
    expect(timerTone(PLENTY, "pick", DEFAULT_DARK_STORE_SLA)).toBe("neutral");
  });
  it("sums today's stage", () => {
    expect(todayText({ onTime: ON_TIME, late: LATE_COUNT })).toBe("12 of 14 on time");
    expect(todayText({ onTime: 0, late: 0 })).toBe("None yet");
  });
});

describe("the pick path", () => {
  it("picks orders not yet packed", () => {
    expect(pickable({ stage: "accept" })).toBe(true);
    expect(pickable({ stage: "handover" })).toBe(false);
  });
  it("links and reads the orders", () => {
    expect(pickPathHref(["a", "b"])).toBe("/online-orders/dark-store/pick?orders=a%2Cb");
    expect(pickOrderIds(" a,b,,a ")).toEqual(["a", "b"]);
    expect(pickOrderIds(undefined)).toEqual([]);
    const many = Array.from({ length: TOO_MANY }, (_, index) => `o${index}`).join(",");
    expect(pickOrderIds(many)).toHaveLength(MAX);
  });
});

describe("bays", () => {
  it("stores upper case and checks the label", () => {
    expect(bayValue(" b-03 ")).toBe("B-03");
    expect(bayProblem("b-03")).toBeUndefined();
    expect(bayProblem("")).toBeUndefined();
    expect(bayProblem("-B")).toBe("Letters, digits and dashes, e.g. B-03");
    expect(bayProblem("B".repeat(TOO_MANY))).toBe("At most 12 characters");
  });
});

describe("slotting", () => {
  const bin = (id: string) => ({ id, code: id.toUpperCase(), zone: "A" });
  const variant = (id: string) => ({ id, sku: id, name: id });
  it("applies only the moves", () => {
    expect(
      slotMoves("b1", {
        lines: [
          {
            rank: 1,
            variant: variant("v1"),
            soldMilli: 1,
            currentBin: bin("a1"),
            suggestedBin: bin("a1"),
            moves: false,
          },
          {
            rank: SECOND_RANK,
            variant: variant("v2"),
            soldMilli: 1,
            currentBin: null,
            suggestedBin: bin("a2"),
            moves: true,
          },
        ],
      }),
    ).toEqual({ branchId: "b1", slots: [{ variantId: "v2", binId: "a2" }] });
    expect(slotMoves("b1", { lines: [] })).toBeNull();
  });
});
