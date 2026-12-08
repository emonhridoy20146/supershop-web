import { expect, test, type Page } from "@playwright/test";
import type { CourierLocationMapDto } from "@supershop/shared";
import { apiOf, productWithStock, requirePassword, signIn, staffMember } from "./helpers";
import {
  FIRST_LOAD_MS,
  ORDER_PAGE,
  PHONE_ORDER_DIGITS,
  ROUND_TRIP_MS,
} from "./online-payment-flow";

/**
 * 7.E17 part 1 on API 014e849 (INT-13, INT-14, D-215): eCourier's location list is fetched and a
 * file of it imported (a bad line is caught); a phone order to Bogura is refused by eCourier until
 * the place is mapped — it is listed among the places not mapped, mapped from the booking's "Map
 * it" link, and booked; the customer's phone record shows in the booking and on the parcel; the
 * mapping is removed; someone who may only look sees the mappings without changing them. INT-15
 * (D-216): the order shows what the map service read from its address, and the mapping editor
 * reads a typed address into our place. Needs the API started with ECOURIER_MODE=fake,
 * GEOCODER_MODE=fake and MAPS_MODE=fake.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one courier order is enough");
test.beforeEach(requirePassword);

const LONG_TEST_MS = 300_000;
/** The worker reads new addresses every minute; the test also asks for a run. */
const GEOCODE_MS = 120_000;
const POLL_MS = 3000;
const DISTRICT = "Bogura";
/**
 * The toast after fetching or importing: "eCourier: 5 added · 0 updated · 0 no longer listed"
 * matches, "Not saved" does not.
 * https://regex101.com/?regex=%5EeCourier%3A%20%5Cd%2B%20added&testString=eCourier%3A%205%20added
 */
const LIST_UPDATED = /^eCourier: \d+ added/u;
/**
 * A toast that one location left the list: "eCourier: 0 added · 5 updated · 1 no longer listed"
 * matches, "… · 0 no longer listed" does not.
 * https://regex101.com/?regex=%C2%B7%201%20no%20longer%20listed%24&testString=eCourier%3A%200%20added%20%C2%B7%205%20updated%20%C2%B7%201%20no%20longer%20listed
 */
const ONE_DROPPED = /· 1 no longer listed$/u;
/**
 * A mapping's remove button: "Remove the mapping for Sadar, Bogura" matches, "Remove" does not.
 * https://regex101.com/?regex=%5ERemove%20the%20mapping&testString=Remove%20the%20mapping%20for%20Bogura
 */
const REMOVE_MAPPING = /^Remove the mapping/u;
const FAKE_FILE = [
  "level,id,name,parent,postcode",
  "city,1,Dhaka",
  "zone,11,Gulshan,1",
  "zone,12,Mirpur,1",
  "area,111,Gulshan 1,11,1212",
  "area,121,Mirpur 10,12,1216",
  "area,122,Mirpur 11,12,1216",
].join("\n");

const noDialog = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);

/** Mappings of the district left by an earlier run, so the booking is refused again. */
async function clearMappings(api: ReturnType<typeof apiOf>) {
  const maps = await api.get<CourierLocationMapDto[]>(
    `/couriers/location-maps?courier=ecourier&q=${DISTRICT}&pageSize=100`,
  );
  await Promise.all(maps.map((map) => api.delete(`/couriers/location-maps/${map.id}`)));
}

test("eCourier: list fetched and imported, a place mapped from the booking, phone record", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, barcode, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.couriers", { value: ["ecourier"], branchId });
  await clearMappings(api);
  try {
    // eCourier's list: fetched, then a file imported with a bad line caught first.
    await page.goto("/couriers/locations/list?courier=ecourier");
    await expect(page.getByRole("heading", { name: "Courier locations" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(
      page.getByText("eCourier: Every booking needs its city / district, zone / thana and area."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Fetch from eCourier" }).click();
    await expect(page.getByText(LIST_UPDATED)).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(page.getByRole("table", { name: "eCourier's locations" })).toContainText(
      "Gulshan 1",
    );
    await page.getByRole("button", { name: "Import a file" }).click();
    const importing = page.getByRole("dialog", { name: "Import eCourier's locations" });
    await importing.getByLabel("Locations").fill("town,9,Nowhere");
    await importing.getByRole("button", { name: "Import" }).click();
    await expect(importing.getByText("Line 1: The level is not city, zone or area")).toBeVisible();
    await importing.getByLabel("Locations").fill(FAKE_FILE);
    await expect(importing.getByText("6 read")).toBeVisible();
    await importing.getByRole("button", { name: "Import" }).click();
    await expect(page.getByText(LIST_UPDATED)).toBeVisible({ timeout: ROUND_TRIP_MS });
    await page.getByPlaceholder("Search a name").fill("Mirpur 11");
    await expect(page.getByRole("table", { name: "eCourier's locations" })).toContainText(
      "Mirpur 11",
      { timeout: ROUND_TRIP_MS },
    );
    // Fetching again drops what eCourier no longer lists.
    await page.getByRole("button", { name: "Fetch from eCourier" }).click();
    await expect(page.getByText(ONE_DROPPED)).toBeVisible({ timeout: ROUND_TRIP_MS });

    // A phone order to Bogura, packed.
    await page.goto("/online-orders/new");
    await expect(page.getByRole("heading", { name: "Phone order" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await page
      .getByLabel("Mobile number")
      .fill(`01799${String(Date.now()).slice(-PHONE_ORDER_DIGITS)}`);
    await page.getByLabel("Name", { exact: true }).fill("E2E eCourier buyer");
    await page.locator("#order-add").click();
    await page.keyboard.type(barcode);
    await page.getByRole("option", { name }).click();
    await page.locator("#order-fulfilment").click();
    await page.getByRole("option", { name: "Courier (outside our delivery areas)" }).click();
    await page.locator("#order-map").click();
    await page.keyboard.type("Satmatha");
    await page.getByRole("option", { name: "Satmatha, Bogura" }).click();
    // The fake map service reads any address naming Mirpur as Mirpur 10, Dhaka.
    await page.getByLabel("House and road").fill("House 7, Mirpur Road");
    await page.getByRole("button", { name: "Place the order" }).click();
    await expect(page).toHaveURL(ORDER_PAGE, { timeout: ROUND_TRIP_MS });
    const orderUrl = page.url();
    const orderId = orderUrl.split("/").pop() ?? "";
    const order = await api.get<{ items: { id: string; qtyMilli: number }[] }>(
      `/orders/${orderId}`,
    );
    await api.post(`/orders/${orderId}/confirm`, {});
    await api.post(`/orders/${orderId}/start-picking`, {});
    await api.post(`/orders/${orderId}/pick`, {
      lines: order.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
    });
    await api.post(`/orders/${orderId}/pack`, {});

    // The map service's reading of the address shows beside it.
    await api.post("/jobs/address-geocode/run", {});
    await expect
      .poll(
        async () =>
          (await api.get<{ geocoded: { area: string | null } | null }>(`/orders/${orderId}`))
            .geocoded?.area ?? null,
        { timeout: GEOCODE_MS, intervals: [POLL_MS] },
      )
      .toBe("Mirpur 10");
    await page.goto(orderUrl);
    await page
      .getByRole("tab", { name: "Customer and delivery" })
      .click({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText("Map reading")).toBeVisible();
    await expect(page.getByText("Mirpur 10, Mirpur, Dhaka · 1216")).toBeVisible();
    await expect(
      page.getByText("Read by the test map service · 90% sure · down to the area"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", {
        name: "The point read, 23.8069, 90.3687, on a map (opens in a new tab)",
      }),
    ).toBeVisible();

    // The place is listed among those not mapped.
    await page.goto("/couriers/locations/gaps?courier=ecourier");
    await expect(page.getByRole("list", { name: "Places not mapped" })).toContainText(DISTRICT, {
      timeout: FIRST_LOAD_MS,
    });

    // Booking: the phone record first, then refused until the place is mapped.
    await page.goto(orderUrl);
    await page.getByRole("button", { name: "Book courier" }).click({ timeout: FIRST_LOAD_MS });
    const book = page.getByRole("dialog");
    await book.locator("#parcel-courier").click();
    await page.getByRole("option", { name: "eCourier" }).click();
    await book.getByRole("button", { name: "Check the phone" }).click();
    await expect(book.getByText("No courier history")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(book.getByText("No parcels on record")).toBeVisible();
    await book.getByRole("button", { name: "Book courier" }).click();
    await expect(book.getByText("The address is not mapped for this courier")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await book.getByRole("link", { name: "Map it" }).click();
    const mapping = page.getByRole("dialog", { name: "Map a place" });
    await expect(mapping).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(mapping.locator("#map-district")).toContainText(DISTRICT);
    await mapping.getByRole("button", { name: "Save the mapping" }).click();
    await expect(mapping.getByText("Choose at least one of the courier's locations")).toBeVisible();
    await mapping.locator("#map-courier-city").click();
    await page.getByRole("option", { name: "Dhaka" }).click();
    await mapping.locator("#map-courier-zone").click();
    await page.getByRole("option", { name: "Gulshan" }).click();
    await mapping.locator("#map-courier-area").click();
    await page.getByRole("option", { name: "Gulshan 1" }).click();
    await mapping.getByRole("button", { name: "Save the mapping" }).click();
    await expect(page.getByText("mapped to eCourier")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await noDialog(page);
    const maps = page.getByRole("table", { name: "Location mappings" });
    await expect(maps).toContainText(DISTRICT, { timeout: ROUND_TRIP_MS });
    await expect(maps).toContainText("Gulshan 1");

    // Booked now; the parcel shows the phone check.
    await page.goto(orderUrl);
    await page.getByRole("button", { name: "Book courier" }).click({ timeout: FIRST_LOAD_MS });
    const again = page.getByRole("dialog");
    await again.locator("#parcel-courier").click();
    await page.getByRole("option", { name: "eCourier" }).click();
    await again.getByRole("button", { name: "Book courier" }).click();
    await noDialog(page);
    await page.getByRole("tab", { name: "Parcel" }).click();
    await expect(page.getByText("Booked, waiting for pickup").first()).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByText("Phone check")).toBeVisible();
    await expect(page.getByText("No courier history")).toBeVisible();

    // Someone who may only look: the mappings, no changes.
    const viewer = await staffMember(browser, page, branchId, {
      roleKey: "e2e-courier-viewer",
      permissions: ["courier.view"],
      label: "Courier viewer",
    });
    await viewer.page.goto("/couriers/locations?courier=ecourier");
    await expect(viewer.page.getByRole("table", { name: "Location mappings" })).toContainText(
      DISTRICT,
      { timeout: FIRST_LOAD_MS },
    );
    await expect(viewer.page.getByRole("button", { name: "Map a place" })).toHaveCount(0);
    await expect(viewer.page.getByRole("button", { name: "Remove" })).toHaveCount(0);
    await viewer.page.context().close();

    // The editor reads a typed address into our place.
    await page.goto("/couriers/locations?courier=ecourier");
    await page.getByRole("button", { name: "Map a place" }).click({ timeout: FIRST_LOAD_MS });
    const editor = page.getByRole("dialog", { name: "Map a place" });
    await editor.getByLabel("Address to read").fill("Dhk");
    await editor.getByRole("button", { name: "Read it" }).click();
    await expect(editor.getByText("Type 5 to 300 characters of the address")).toBeVisible();
    await editor.getByLabel("Address to read").fill("Station Road, Rangpur");
    await editor.getByLabel("Address to read").press("Enter");
    await expect(editor.getByText("The map service could not read this address")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await editor.getByLabel("Address to read").fill("House 12, Road 3, Mirpur 10, Dhaka");
    await editor.getByRole("button", { name: "Read it" }).click();
    await expect(editor.getByText("Mirpur 10, Mirpur, Dhaka · 1216")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await editor.getByRole("button", { name: "Use this place" }).click();
    await expect(editor.locator("#map-district")).toContainText("Dhaka");
    await expect(editor.locator("#map-upazila")).toHaveValue("Mirpur");
    await expect(editor.locator("#map-area")).toHaveValue("Mirpur 10");
    await editor.getByRole("button", { name: "Cancel" }).click();
    await noDialog(page);

    // The mapping is removed.
    await page.goto("/couriers/locations?courier=ecourier");
    await page.getByPlaceholder("Search a district, upazila or area").fill(DISTRICT);
    await page
      .getByRole("table", { name: "Location mappings" })
      .getByRole("button", { name: REMOVE_MAPPING })
      .first()
      .click({ timeout: FIRST_LOAD_MS });
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("removed")).toBeVisible({ timeout: ROUND_TRIP_MS });
  } finally {
    await clearMappings(api);
    await api.put("/settings/online.couriers", { value: [], branchId });
  }
});
