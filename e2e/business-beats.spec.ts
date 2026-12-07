import { expect, test } from "@playwright/test";
import type { BeatDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.21 (B2B-06, B2B-07): beats and visits. The owner makes a beat: a form without a
 * name or rep is refused at those fields; two shops are added and the second moved first; the beat page shows
 * the route in that order; a visit recorded on it shows on the beat and on the Visits screen;
 * the beat is turned off.
 */
test.beforeEach(requirePassword);

const STAMP_DIGITS = 6;

test("a beat is made with its route in order, shows its visits and is turned off", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ user: { id: string; name: string }; branches: { id: string }[] }>(
    "/auth/me",
  );
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const shops = ["North", "South"].map((side, index) => ({
    id: uuidv7(),
    legalName: `E2E ${side} Store ${stamp} Ltd`,
    phone: `0184${stamp}${index}`,
  }));
  await Promise.all(
    shops.map((shop) =>
      api.post("/b2b/customers", {
        newCustomer: { id: shop.id, name: shop.legalName.replace(" Ltd", ""), phone: shop.phone },
        legalName: shop.legalName,
        branchId,
        addresses: [
          {
            id: uuidv7(),
            label: "Shop",
            address: { line: "1 Hat Road", area: "Sadar" },
            isDefault: true,
          },
        ],
      }),
    ),
  );
  const [north, south] = shops;
  if (!north || !south) throw new Error("No shops");
  const beatName = `E2E route ${stamp}`;

  await page.goto("/business-sales/customers");
  await page.getByRole("link", { name: "Beats" }).click();
  await expect(page.getByRole("heading", { name: "Beats" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "New beat" }).first().click();
  await page.getByRole("checkbox", { name: "Tuesday" }).check();
  await page.getByRole("button", { name: "Make beat" }).click();
  await expect(page.getByText("Name the beat")).toBeVisible();
  await expect(page.getByText("Choose the sales rep who walks it")).toBeVisible();

  await page.getByRole("textbox", { name: "Name", exact: true }).fill(beatName);
  await page.getByRole("combobox", { name: "Sales rep" }).click();
  await page.getByPlaceholder("Search…").fill(me.user.name);
  await page.getByRole("option", { name: me.user.name }).first().click();
  await page.getByRole("checkbox", { name: "Thursday" }).check();
  const addShop = async (legalName: string) => {
    await page.getByRole("combobox", { name: "Add a shop" }).click();
    await page.getByPlaceholder("Search…").fill(legalName);
    await page.getByRole("option", { name: legalName }).click();
  };
  await addShop(north.legalName);
  await addShop(south.legalName);
  const route = page.getByRole("list", { name: "Route" });
  await expect(route.getByRole("listitem")).toHaveCount(shops.length);
  await page.getByRole("button", { name: `Move E2E South Store ${stamp} earlier` }).click();
  await page.getByRole("button", { name: "Make beat" }).click();

  await expect(page.getByRole("heading", { name: beatName, exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("Tuesday, Thursday")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Route" }).getByRole("listitem").first(),
  ).toContainText(south.legalName);
  const beatId = page.url().split("/").pop() ?? "";
  const saved = await api.get<BeatDto>(`/b2b/beats/${beatId}`);
  expect(saved.customers.map((stop) => stop.id)).toEqual([south.id, north.id]);

  // A visit the rep records on their phone shows on the beat and on the Visits screen.
  await api.post("/b2b/visits", {
    id: uuidv7(),
    customerId: south.id,
    beatId,
    outcome: "closed",
    note: "Shutter down at noon",
  });
  await page.reload();
  await page.getByRole("tab", { name: "Visits" }).click();
  const visits = page.getByRole("list", { name: "Visits on this beat" });
  await expect(visits).toContainText("Shop closed", { timeout: FIRST_LOAD_MS });
  await expect(visits).toContainText("Shutter down at noon");
  await page.getByRole("link", { name: "All visits" }).click();
  await expect(page.getByRole("heading", { name: "Visits" })).toBeVisible();
  await expect(page.getByText("Shutter down at noon").first()).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });

  await page.goto(`/business-sales/beats/${beatId}`);
  await page.getByRole("button", { name: "More actions" }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("menuitem", { name: "Turn off" }).click();
  await expect
    .poll(async () => (await api.get<BeatDto>(`/b2b/beats/${beatId}`)).isActive)
    .toBe(false);
  await expect(page.getByText("Off").first()).toBeVisible();
});
