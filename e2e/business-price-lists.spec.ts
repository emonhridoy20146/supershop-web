import { expect, test } from "@playwright/test";
import type { B2bPriceListDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.21 (B2B-02): price lists. The owner makes a list with a product below its shelf price
 * and a quantity break; a break without its quantity is refused; the list page shows the break in
 * the product's unit and compares each price with the shelf; the break price is edited; the list is turned off.
 */
test.beforeEach(requirePassword);

const STAMP_DIGITS = 6;
/** The test soap sells at ৳60 on the shelf. */
const LIST_TAKA = "55";
const BREAK_TAKA = "50";
const NEW_BREAK_TAKA = "48";
const BREAK_QTY = "10";
const LIST_PAISA = 5_500;
const NEW_BREAK_PAISA = 4_800;
const BREAK_MILLI = 10_000;
/** The first-unit price and the break. */
const PRICE_ROWS = 2;

test("a price list with a quantity break is made, edited and turned off", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name } = await productWithStock(page);
  const listName = `E2E Wholesale list ${String(Date.now()).slice(-STAMP_DIGITS)}`;

  await page.goto("/business-sales/customers");
  await page.getByRole("link", { name: "Price lists" }).click();
  await expect(page.getByRole("heading", { name: "Price lists" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "New price list" }).first().click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(listName);
  await page.getByRole("combobox", { name: "Add a product" }).click();
  await page.getByPlaceholder("Search…").fill(name);
  await page.getByRole("option", { name }).first().click();
  await page.getByLabel(`Price of ${name}`).fill(LIST_TAKA);
  await page.getByRole("button", { name: "Add a break" }).click();
  await page.getByLabel(`Break price of ${name}`).fill(BREAK_TAKA);
  await page.getByRole("button", { name: "Make price list" }).click();
  await expect(page.getByText("Enter the quantity this price starts at")).toBeVisible();
  await page.getByLabel(`From quantity, ${name}`).fill(BREAK_QTY);
  await page.getByRole("button", { name: "Make price list" }).click();

  await expect(page.getByRole("heading", { name: listName })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const prices = page.getByRole("table", { name: "Prices" });
  await expect(prices).toContainText("From the first unit");
  await expect(prices.getByText("Below shelf")).toHaveCount(PRICE_ROWS);
  const listId = page.url().split("/").pop() ?? "";
  // Each break is in the product's own unit (the soap is sold by the piece).
  const made = await api.get<B2bPriceListDto>(`/b2b/price-lists/${listId}`);
  expect(made.items[0]).toMatchObject({ saleType: "piece" });
  await expect(prices).toContainText(`From ${BREAK_QTY} ${made.items[0]?.unitCode ?? ""}`);

  await page.getByRole("link", { name: "Edit prices" }).click();
  await page.getByLabel(`Break price of ${name}`).fill(NEW_BREAK_TAKA);
  await page.getByRole("button", { name: "Save prices" }).click();
  await expect(page.getByRole("heading", { name: listName, exact: true })).toBeVisible();
  const saved = await api.get<B2bPriceListDto>(`/b2b/price-lists/${listId}`);
  expect(saved.items.map((item) => [item.minQtyMilli, item.pricePaisa])).toEqual([
    [0, LIST_PAISA],
    [BREAK_MILLI, NEW_BREAK_PAISA],
  ]);

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Turn off" }).click();
  await expect
    .poll(async () => (await api.get<B2bPriceListDto>(`/b2b/price-lists/${listId}`)).isActive)
    .toBe(false);
  await expect(page.getByText("Off").first()).toBeVisible();
});
