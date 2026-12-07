import type { OrderDto, RiderRouteDto, RiderStopDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { distanceText, moveStop, routeStops, routeSummary, sharesLocation } from "./route-model";

const SHORT_M = 348;
const NEAR_M = 4;
const LEG_M = 1_234;
const LONG_M = 14_420;
/** Places in a three-stop route. */
const FIRST = 0;
const LAST = 2;
const SECOND_STOP = 2;
const THIRD_STOP = 3;
const THREE_STOPS = 3;

const order = (id: string, status: OrderDto["status"] = "packed") => ({ id, status }) as OrderDto;
const stop = (id: string, position: number): RiderStopDto =>
  ({ position, order: { id }, legM: null, navigationUrl: "" }) as unknown as RiderStopDto;
const route = (stops: RiderStopDto[], patch: Partial<RiderRouteDto> = {}): RiderRouteDto => ({
  branch: { id: "b", code: "MN", name: "Main", location: null },
  ordering: "suggested",
  stops,
  totalM: LEG_M,
  proof: "otp_or_photo",
  shareLocation: true,
  ...patch,
});

describe("the rider's route (ONL-15)", () => {
  it("reads distances in metres below a kilometre, then kilometres", () => {
    expect(distanceText(SHORT_M)).toBe("350 m");
    expect(distanceText(NEAR_M)).toBe("10 m");
    expect(distanceText(LEG_M)).toBe("1.2 km");
    expect(distanceText(LONG_M)).toBe("14 km");
  });

  it("moves a stop up or down, never past either end", () => {
    expect(moveStop(["a", "b", "c"], LAST, -1)).toEqual(["a", "c", "b"]);
    expect(moveStop(["a", "b", "c"], FIRST, 1)).toEqual(["b", "a", "c"]);
    expect(moveStop(["a", "b", "c"], FIRST, -1)).toEqual(["a", "b", "c"]);
    expect(moveStop(["a", "b", "c"], LAST, 1)).toEqual(["a", "b", "c"]);
  });

  it("lists orders in route order, new ones last, closed ones left out", () => {
    const stops = routeStops(
      route([stop("b", 1), stop("gone", SECOND_STOP), stop("a", THIRD_STOP)]),
      [order("a"), order("b"), order("new")],
    );
    expect(stops.map((entry) => [entry.order.id, entry.stop?.position ?? null])).toEqual([
      ["b", 1],
      ["a", THIRD_STOP],
      ["new", null],
    ]);
    expect(routeStops(undefined, [order("a")]).map((entry) => entry.order.id)).toEqual(["a"]);
  });

  it("shares the position only while an order is out and the branch allows it", () => {
    const out = [order("a", "out_for_delivery")];
    expect(sharesLocation(route([]), out)).toBe(true);
    expect(sharesLocation(route([]), [order("a")])).toBe(false);
    expect(sharesLocation(route([], { shareLocation: false }), out)).toBe(false);
    expect(sharesLocation(undefined, out)).toBe(false);
  });

  it("sums the route up in a line", () => {
    expect(routeSummary(route([]), THREE_STOPS)).toBe("3 stops · 1.2 km in all · nearest first");
    expect(routeSummary(route([], { ordering: "rider", totalM: null }), 1)).toBe(
      "1 stop · in your order",
    );
  });
});
