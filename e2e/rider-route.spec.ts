import { expect, test } from "@playwright/test";
import type { OrderDto, RiderRouteDto } from "@supershop/shared";
import {
  apiLogMark,
  apiOf,
  doorCodeAfter,
  productWithStock,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.20 (ONL-15, D-172): the rider's phone at `/m/delivery`. The stops come in route order
 * with directions; the rider moves one and the API keeps their order; while an order is out the
 * phone shares its position (the back office sees it) until the rider pauses it; the order out
 * is delivered from its card with the customer's code.
 */
test.skip(({ isMobile }) => isMobile, "Runs once at phone size in its own context");
test.beforeEach(requirePassword);

const FEE_PAISA = 3_000;
const QTY_MILLI = 1_000;
const STAMP_DIGITS = 6;
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;
const PHONE_SIZE = { width: PHONE_WIDTH, height: PHONE_HEIGHT };
/** Satmatha, Bogura. */
const RIDER_LAT = 24.8465;
const RIDER_LNG = 89.3773;
const RIDER = { latitude: RIDER_LAT, longitude: RIDER_LNG };
const PAISA_PER_TAKA = 100;
/**
 * A directions link in the phone's map app: "https://www.google.com/maps/dir/?api=1" matches,
 * "https://maps.example.com" does not.
 * https://regex101.com/?regex=google%5C.com%5C%2Fmaps&testString=https%3A%2F%2Fwww.google.com%2Fmaps%2Fdir%2F%3Fapi%3D1
 */
const MAPS_LINK = /google\.com\/maps/;
/** Coordinates as the API keeps them (6 decimals). */
const COORD_DIGITS = 4;

/** Delivers every stop the owner still has (a run that failed half-way leaves some out). */
async function clearRoute(api: ReturnType<typeof apiOf>) {
  const route = await api.get<RiderRouteDto>("/orders/my-route");
  await route.stops.reduce(async (previous, stop) => {
    await previous;
    const from = apiLogMark();
    const action = stop.order.status === "out_for_delivery" ? "delivery-code" : "dispatch";
    await api.post(`/orders/${stop.order.id}/${action}`, {});
    const otp = await doorCodeAfter(from, stop.order.contactPhone);
    const { codDuePaisa } = await api.get<OrderDto>(`/orders/${stop.order.id}`);
    await api.post(`/orders/${stop.order.id}/deliver`, { codCollectedPaisa: codDuePaisa, otp });
  }, Promise.resolve());
}

test("a rider follows, reorders and shares their route", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{ user: { id: string } }>("/auth/me");
  await clearRoute(api);
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const area = `E2E route ${stamp}`;
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.riderCashLimitPaisa", { value: 0, branchId });
  await api.put("/settings/online.riderLocationSharing", { value: true, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: FEE_PAISA,
    minOrderPaisa: 0,
  });
  /** A packed order given to the owner as rider. */
  const packedOrder = async (suffix: string) => {
    const phone = `0174${suffix}${stamp}`;
    const placed = await api.post<OrderDto>("/orders", {
      id: uuidv7(),
      branchId,
      source: "phone",
      customer: { phone, name: `E2E Stop ${suffix}` },
      fulfilment: "delivery",
      speed: "next_day",
      address: { line: `House ${suffix}`, area },
      paymentMethod: "cod",
      lines: [{ variantId, qtyMilli: QTY_MILLI }],
    });
    await api.post(`/orders/${placed.id}/confirm`, {});
    await api.post(`/orders/${placed.id}/start-picking`, {});
    await api.post(`/orders/${placed.id}/pick`, {
      lines: placed.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
    });
    await api.post(`/orders/${placed.id}/pack`, {});
    await api.post(`/orders/${placed.id}/assign`, { userId: me.user.id });
    return { ...placed, phone };
  };
  const first = await packedOrder("1");
  const second = await packedOrder("2");
  const sent = apiLogMark();
  await api.post(`/orders/${second.id}/dispatch`, {});
  const code = await doorCodeAfter(sent, second.phone);
  const positions = async () => {
    const route = await api.get<RiderRouteDto>("/orders/my-route");
    const at = (id: string) => route.stops.findIndex((stop) => stop.order.id === id);
    return { ordering: route.ordering, first: at(first.id), second: at(second.id) };
  };

  const phone = await browser.newContext({
    viewport: PHONE_SIZE,
    geolocation: RIDER,
    permissions: ["geolocation"],
  });
  const rider = await phone.newPage();
  try {
    await signIn(rider);
    await rider.goto("/m/delivery");
    const stops = rider.getByRole("list", { name: "Stops in order" });
    await expect(stops).toContainText(first.number, { timeout: FIRST_LOAD_MS });
    await expect(stops).toContainText(second.number);
    await expect(
      rider.getByRole("link", { name: `Directions to order ${second.number}` }),
    ).toHaveAttribute("href", MAPS_LINK);

    // The phone shares where it is while the second order is out.
    await expect(
      rider.getByText("Customers with an order out can see where you are."),
    ).toBeVisible();
    await expect
      .poll(async () => (await api.get<OrderDto>(`/orders/${second.id}`)).riderLocation?.lat ?? 0, {
        timeout: ROUND_TRIP_MS,
      })
      .toBeCloseTo(RIDER.latitude, COORD_DIGITS);
    await rider.getByRole("button", { name: "Pause sharing" }).click();
    await expect(rider.getByText("Your position is not shared.")).toBeVisible();
    await rider.getByRole("button", { name: "Share again" }).click();

    // The rider takes the first order one place later; the API keeps the rider's order.
    const before = await positions();
    const later = rider.getByRole("button", { name: `Move order ${first.number} later` });
    const earlier = rider.getByRole("button", { name: `Move order ${first.number} earlier` });
    const step = (await later.isEnabled()) ? 1 : -1;
    await (step === 1 ? later : earlier).click();
    await expect.poll(async () => (await positions()).first).toBe(before.first + step);
    expect((await positions()).ordering).toBe("rider");
    await expect(rider.getByText("in your order", { exact: false })).toBeVisible();

    // The order out is delivered from its card with the customer's code.
    const card = stops.getByRole("listitem").filter({ hasText: second.number });
    await card.getByRole("button", { name: "Delivered" }).click();
    const dialog = rider.getByRole("dialog");
    const due = (await api.get<OrderDto>(`/orders/${second.id}`)).codDuePaisa;
    await dialog.getByLabel("Cash taken").fill(String(due / PAISA_PER_TAKA));
    await dialog.getByLabel("Customer's code").fill(code);
    await dialog.getByRole("button", { name: "Delivered" }).click();
    await expect(dialog).toBeHidden();
    await expect(stops).not.toContainText(second.number, { timeout: ROUND_TRIP_MS });
    // Nothing is out any more: the phone stops sharing.
    await expect(rider.getByText("Customers with an order out can see where you are.")).toHaveCount(
      0,
    );
  } finally {
    await phone.close();
    // The first order goes out and is delivered so later runs start from a clean route.
    const out = apiLogMark();
    await api.post(`/orders/${first.id}/dispatch`, {});
    const firstCode = await doorCodeAfter(out, first.phone);
    await api.post(`/orders/${first.id}/deliver`, {
      codCollectedPaisa: (await api.get<OrderDto>(`/orders/${first.id}`)).codDuePaisa,
      otp: firstCode,
    });
  }
});
