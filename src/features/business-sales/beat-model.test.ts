import type { BeatDto, BusinessCustomerDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  addStop,
  beatBody,
  beatForm,
  beatProblems,
  emptyBeat,
  moveStop,
  toggleWeekday,
  weekdaysText,
} from "./beat-model";

const FIRST = 1;
const SECOND = 2;

const company = (id: string) =>
  ({
    id,
    legalName: `${id} Ltd`,
    customer: { id, code: id.toUpperCase(), name: id },
  }) as unknown as BusinessCustomerDto;

describe("beats (B2B-06)", () => {
  it("adds shops once, in order, and moves them along the route", () => {
    const stops = addStop(addStop(addStop([], company("a")), company("b")), company("a"));
    expect(stops.map((stop) => stop.id)).toEqual(["a", "b"]);
    expect(moveStop(stops, 1, -1).map((stop) => stop.id)).toEqual(["b", "a"]);
    expect(moveStop(stops, 0, -1).map((stop) => stop.id)).toEqual(["a", "b"]);
    expect(moveStop(stops, 1, 1).map((stop) => stop.id)).toEqual(["a", "b"]);
  });

  it("keeps the week in order and names it", () => {
    const days = toggleWeekday(toggleWeekday([], "tue", true), "sat", true);
    expect(days).toEqual(["sat", "tue"]);
    expect(toggleWeekday(days, "sat", false)).toEqual(["tue"]);
    expect(weekdaysText(days)).toBe("Saturday, Tuesday");
    expect(weekdaysText(["sat", "sun", "mon", "tue", "wed", "thu", "fri"])).toBe("Every day");
  });

  it("asks for a name, branch, rep and day, then sends the route in order", () => {
    expect(beatProblems(emptyBeat(""))).toEqual({
      name: "Name the beat",
      branchId: "Choose the branch",
      salesRepId: "Choose the sales rep who walks it",
      weekdays: "Tick at least one day",
    });
    const form = {
      ...emptyBeat("br"),
      name: " Bazar line ",
      salesRep: { id: "rep", name: "Rep" },
      weekdays: ["sun" as const],
      stops: addStop(addStop([], company("b")), company("a")),
    };
    expect(beatProblems(form)).toEqual({});
    expect(beatBody(form)).toEqual({
      name: "Bazar line",
      branchId: "br",
      salesRepId: "rep",
      weekdays: ["sun"],
      customerIds: ["b", "a"],
    });
  });

  it("reads a saved beat in visiting order", () => {
    const beat = {
      name: "Bazar",
      branch: { id: "br" },
      salesRep: { id: "rep", name: "Rep" },
      weekdays: ["mon"],
      customers: [
        { position: SECOND, id: "b", code: "B", name: "b", legalName: null, address: null },
        { position: FIRST, id: "a", code: "A", name: "a", legalName: null, address: null },
      ],
    } as unknown as BeatDto;
    expect(beatForm(beat).stops.map((stop) => stop.id)).toEqual(["a", "b"]);
  });
});
