import type { OrderDto, RiderRouteDto, RiderStopDto } from "@supershop/shared";

/** ONL-15: how often the rider's phone sends its position while an order is out (API: 12/min). */
export const LOCATION_SEND_MS = 20_000;
const METRES_PER_KM = 1_000;
/** Below this a distance reads in metres, rounded to tens. */
const METRES_SHOWN_BELOW = 1_000;
const METRES_STEP = 10;
/** From this many kilometres a distance drops its decimal. */
const WHOLE_KM_FROM = 10;

/** "350 m", "1.2 km", "14 km". */
export function distanceText(metres: number): string {
  if (metres < METRES_SHOWN_BELOW)
    return `${Math.max(METRES_STEP, Math.round(metres / METRES_STEP) * METRES_STEP)} m`;
  const km = metres / METRES_PER_KM;
  const shown = km < WHOLE_KM_FROM ? km.toFixed(1) : String(Math.round(km));
  return `${shown} km`;
}

/** The ids in a new order after moving the one at `index` by `delta` places (clamped). */
export function moveStop(ids: readonly string[], index: number, delta: number): string[] {
  const target = Math.min(ids.length - 1, Math.max(0, index + delta));
  if (target === index || index < 0 || index >= ids.length) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(index, 1);
  if (moved !== undefined) next.splice(target, 0, moved);
  return next;
}

/** A stop of the route with the full order the deliver form needs. */
export interface RouteStop {
  readonly stop: RiderStopDto | null;
  readonly order: OrderDto;
}

/**
 * The rider's orders in route order. Orders the route does not list yet (just given to them)
 * follow at the end; route stops whose order is no longer open are left out.
 */
export function routeStops(
  route: RiderRouteDto | undefined,
  orders: readonly OrderDto[],
): RouteStop[] {
  const byId = new Map(orders.map((order) => [order.id, order]));
  const inRoute = (route?.stops ?? []).flatMap((stop) => {
    const order = byId.get(stop.order.id);
    return order ? [{ stop, order }] : [];
  });
  const listed = new Set(inRoute.map((entry) => entry.order.id));
  const rest = orders
    .filter((order) => !listed.has(order.id))
    .map((order) => ({ stop: null, order }));
  return [...inRoute, ...rest];
}

/** The position is shared while the branch allows it and an order is on its way. */
export function sharesLocation(
  route: RiderRouteDto | undefined,
  orders: readonly OrderDto[],
): boolean {
  return (
    Boolean(route?.shareLocation) && orders.some((order) => order.status === "out_for_delivery")
  );
}

/** A sentence on the route: "3 stops · 4.2 km in all · nearest first". */
export function routeSummary(route: RiderRouteDto, stops: number): string {
  const parts = [stops === 1 ? "1 stop" : `${stops} stops`];
  if (route.totalM !== null) parts.push(`${distanceText(route.totalM)} in all`);
  parts.push(route.ordering === "rider" ? "in your order" : "nearest first");
  return parts.join(" · ");
}
