import { expect, test } from "@playwright/test";
import { phoneOrder } from "./delivered-order";
import { requirePassword, signIn, staffMember, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E12 on API 7ade887 (ONL-27, ONL-28, D-209): the dark-store board with its SLA timers, a pick
 * path through the product's pick bin, a handover bay; then a rider trip planned from the packed
 * orders, the handover scan that refuses a missing bag, and the rider's trip on My deliveries.
 */

const QTY_MILLI = 1_000;
const ZONE_DIGITS = 5;
const BASE36 = 36;
const TWO_STOPS = 2;
/**
 * A running SLA clock: "4:05 left" or "1:30 late" matches, "4:05" does not.
 * https://regex101.com/?regex=left%7Clate&testString=4%3A05%20left
 */
const CLOCK = /left|late/u;
/**
 * The trip page's heading: "Trip TR-0001" matches, "Rider trips" does not.
 * https://regex101.com/?regex=%5ETrip%20&testString=Trip%20TR-0001
 */
const TRIP_HEADING = /^Trip /u;
/**
 * A trip page's address: "/online-orders/trips/0193…" matches, "/online-orders/trips" does not.
 * https://regex101.com/?regex=%5C%2Fonline-orders%5C%2Ftrips%5C%2F.%2B&testString=%2Fonline-orders%2Ftrips%2Fabc
 */
const TRIP_PAGE = /\/online-orders\/trips\/.+/u;

test.beforeEach(requirePassword);

test("dark store: board, pick slot, pick path and handover bay", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, placed, branchId, name } = await phoneOrder(page, QTY_MILLI, "confirmed");
  await api.put("/settings/online.darkStore", { value: true, branchId });
  const locations = await api.get<{ id: string; type: string }[]>(
    `/locations?branchId=${branchId}`,
  );
  const shelf = locations.find((location) => location.type === "backroom") ?? locations[0];
  if (!shelf) throw new Error("The branch has no stock location");
  const zone = `D${Date.now().toString(BASE36).slice(-ZONE_DIGITS).toUpperCase()}`;
  const code = `${zone}-01-01-1`;
  await api.post("/bins", { id: uuidv7(), locationId: shelf.id, code, zone, sortOrder: 1 });

  // The dark-store, trip and masked-call rules are on the rules page.
  await page.goto("/settings/rules");
  await expect(page.getByText("Dark store: minutes per stage")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Waiting to be picked (minutes)").first()).toBeVisible();
  await expect(page.getByText("Most orders on one rider trip")).toBeVisible();
  await expect(page.getByText("Virtual number for masked calls")).toBeVisible();

  // ONL-27: the product goes into its pick bin from the slots page.
  await page.goto("/online-orders/dark-store/slots");
  await expect(page.getByRole("heading", { name: "Pick slots" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByRole("heading", { name: "Suggested slotting" })).toBeVisible();
  await page.getByRole("button", { name: "Put in a bin" }).click();
  const dialog = page.getByRole("dialog", { name: "Put a product in a bin" });
  await dialog.getByRole("button", { name: "Save slot" }).click();
  await expect(dialog.getByText("Choose the product", { exact: true })).toBeVisible();
  await dialog.getByRole("combobox").first().click();
  await page.getByPlaceholder("Search or scan a barcode…").fill(name);
  await page.getByRole("option").filter({ hasText: name }).first().click();
  await dialog.getByRole("combobox").last().click();
  await page.getByPlaceholder("Search or scan a barcode…").fill(code);
  await page.getByRole("option", { name: code }).click();
  await dialog.getByRole("button", { name: "Save slot" }).click();
  await expect(page.getByText(`is picked from ${code}`)).toBeVisible({ timeout: ROUND_TRIP_MS });
  await page.getByPlaceholder("Search bin, SKU or product").fill(code);
  await expect(page.getByRole("table", { name: "Pick slots" }).getByText(code)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // The board: the order waits to be picked, on its clock.
  await page.goto("/online-orders/dark-store");
  await expect(page.getByRole("heading", { name: "Dark store" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const board = page.getByRole("list", { name: "Open orders, most urgent first" });
  const row = board.getByRole("listitem").filter({ hasText: placed.number });
  await expect(row.getByRole("timer")).toHaveText(CLOCK);
  await row.getByRole("checkbox", { name: `Pick ${placed.number}` }).check();
  await page.getByRole("button", { name: "Pick together (1)" }).click();

  // The pick path walks to the slot.
  await expect(page.getByRole("heading", { name: "Pick path" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByRole("list", { name: "Totes" })).toContainText(placed.number);
  await expect(page.getByRole("list", { name: "Stops in walking order" })).toContainText(code);

  // Packed, it waits in a handover bay.
  await api.post(`/orders/${placed.id}/start-picking`, {});
  await api.post(`/orders/${placed.id}/pick`, {
    lines: placed.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
  });
  await api.post(`/orders/${placed.id}/pack`, {});
  await page.goto("/online-orders/dark-store");
  const packed = page
    .getByRole("list", { name: "Open orders, most urgent first" })
    .getByRole("listitem")
    .filter({ hasText: placed.number });
  await packed.getByRole("button", { name: "Set bay" }).click({ timeout: FIRST_LOAD_MS });
  const bay = page.getByRole("dialog");
  await bay.getByLabel("Bay").fill("-x");
  await bay.getByRole("button", { name: "Save bay" }).click();
  await expect(bay.getByText("Letters, digits and dashes, e.g. B-03")).toBeVisible();
  await bay.getByLabel("Bay").fill("b-03");
  await bay.getByRole("button", { name: "Save bay" }).click();
  await expect(page.getByText(`${placed.number} waits in bay B-03`)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(packed.getByRole("button", { name: "Bay B-03" })).toBeVisible();

  // The order page says which bay it waits in.
  await page.goto(`/online-orders/${placed.id}`);
  await expect(page.getByText("Handover bay: B-03")).toBeVisible({ timeout: FIRST_LOAD_MS });
  // ...and the picker can change it from there.
  await page.getByRole("button", { name: "Change the handover bay" }).click();
  const change = page.getByRole("dialog", { name: `Handover bay for ${placed.number}` });
  await change.getByLabel("Bay").fill("B-04");
  await change.getByRole("button", { name: "Save bay" }).click();
  await expect(page.getByText("Handover bay: B-04")).toBeVisible({ timeout: ROUND_TRIP_MS });
});

test("rider trip: plan, scan every bag, hand over, rider sees it", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const first = await phoneOrder(page, QTY_MILLI, "packed");
  const second = await phoneOrder(page, QTY_MILLI, "packed");
  // A rider of their own, so the trip leaves nothing on the owner's route.
  const rider = await staffMember(browser, page, first.branchId, {
    roleKey: "e2e-trip-rider",
    permissions: ["order.view", "order.deliver"],
    label: "Trip rider",
  });

  await page.goto("/online-orders/trips");
  await expect(page.getByRole("heading", { name: "Rider trips" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Plan a trip" }).click();
  await expect(page.getByRole("heading", { name: "Plan a trip" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Plan the trip" }).click();
  await expect(page.getByText("Choose the rider", { exact: true })).toBeVisible();
  await expect(page.getByText("Tick the orders for this trip")).toBeVisible();
  await page.getByRole("combobox", { name: "Rider" }).click();
  await page.getByRole("option", { name: rider.name }).click();
  await page.getByRole("checkbox", { name: `Add ${first.placed.number}` }).check();
  await page.getByRole("checkbox", { name: `Add ${second.placed.number}` }).check();
  await page.getByRole("button", { name: "Plan the trip" }).click();

  // The trip page: two stops, planned; the scan refuses a missing bag and a stranger.
  await expect(page.getByRole("heading", { name: TRIP_HEADING })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const stops = page.getByRole("list", { name: "Stops in order" });
  await expect(stops.getByRole("listitem")).toHaveCount(TWO_STOPS);
  await expect(page.getByText("Planned", { exact: true }).first()).toBeVisible();
  const scan = page.getByLabel("Scanned bags");
  await scan.fill(`${first.placed.number}\nON-NOPE`);
  await page.getByRole("button", { name: "Hand over the trip" }).click();
  await expect(page.getByText("Not scanned yet")).toBeVisible();
  await expect(page.getByText(second.placed.number).first()).toBeVisible();
  await expect(page.getByText("Not on this trip")).toBeVisible();
  await scan.fill(`${first.placed.number}\n${second.placed.number.toLowerCase()}`);
  await expect(page.getByText("2 of 2 bags scanned")).toBeVisible();
  await page.getByRole("button", { name: "Hand over the trip" }).click();
  await expect(page.getByRole("button", { name: "Hand over the trip" })).toHaveCount(0, {
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("Out", { exact: true }).first()).toBeVisible();
  await expect(stops).toContainText("Out for delivery");
  await expect(page.getByText("Handed over")).toBeVisible();
  const tripNumber = (await page.getByRole("heading", { name: TRIP_HEADING }).innerText()).replace(
    TRIP_HEADING,
    "",
  );

  // Each order's page links back to its trip.
  await page.goto(`/online-orders/${first.placed.id}`);
  await expect(page.getByText("Rider trip")).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("link", { name: tripNumber })).toHaveAttribute("href", TRIP_PAGE);

  // The rider's phone: the trip with its stops.
  await rider.page.goto("/m/delivery");
  const mine = rider.page.getByRole("region", { name: "My trips" });
  await expect(mine).toContainText(first.placed.number, { timeout: FIRST_LOAD_MS });
  await expect(mine).toContainText(second.placed.number);
});
