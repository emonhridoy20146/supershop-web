import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E17 part 3 (INT-12, D-217): the owner adds a label-printing scale. Without a verified
 * weighing scale it is blocked and its PLU list held back; linked to one, it lists the SKU with
 * its scale code at the till's price. The SKU's scale label (name line, tare, use-by days) shows
 * in the list and in the PLU file. A failed load is recorded with its reason, then a good one,
 * and the scale is up to date with both loads in its history.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; scale codes are unique across SKUs");
test.beforeEach(requirePassword);

const BASE36 = 36;
const CODE_CHARS = 6;
const PLU_DIGITS = 5;
const PLU_SPACE = 100_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const DHAKA_HOURS = 6;
const DAYS_VALID = 365;
const DATE_LENGTH = 10;
const TARE_GRAMS = "15";
const USE_BY_DAYS = "3";
const LABEL_NAME = "E2E Rui fish";
const FAILURE = "Scale did not answer on the network";

const stamp = () => Date.now().toString(BASE36).toUpperCase().slice(-CODE_CHARS);
const dateIn = (days: number) =>
  new Date(Date.now() + DHAKA_HOURS * HOUR_MS + days * DAY_MS).toISOString().slice(0, DATE_LENGTH);

/** Picks an option of a select in the open dialog by the text it contains. */
async function choose(page: Page, field: string, option: string) {
  await page.getByRole("dialog").getByRole("combobox", { name: field }).click();
  await page.getByRole("option").filter({ hasText: option }).first().click();
}

test("a label scale is set up, gets its PLU list and records its loads", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const pluCode = String(Date.now() % PLU_SPACE).padStart(PLU_DIGITS, "0");
  await api.patch(`/variants/${variantId}`, { scaleCode: pluCode });
  const [product] = await api.get<{ id: string }[]>(
    `/products?q=${encodeURIComponent(name)}&pageSize=1`,
  );
  if (!product) throw new Error("The product was not found");
  const serialNo = `E2E-WS-${stamp()}`;
  const verificationNo = `BSTI-${stamp()}`;
  await api.post("/compliance/scales", {
    id: uuidv7(),
    branchId,
    serialNo,
    location: "Fish counter",
    verificationNo,
    verifiedOn: dateIn(0),
    expiresOn: dateIn(DAYS_VALID),
  });

  // Added from the list: blocked until it is linked to a verified weighing scale.
  const code = `E2E-${stamp()}`;
  const title = `${code} · E2E fish counter scale`;
  await page.goto("/inventory/label-scales");
  await page.getByRole("button", { name: "Add a scale" }).first().click({ timeout: FIRST_LOAD_MS });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add the scale" }).click();
  await expect(dialog.getByText("Choose the make")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Code", exact: true }).fill(code);
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("E2E fish counter scale");
  await choose(page, "Make", "Other (CSV import)");
  await dialog.getByRole("button", { name: "Add the scale" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: ROUND_TRIP_MS });
  const scalePage = page.url();
  await expect(page.getByText("It may not get PLUs")).toBeVisible();
  await expect(page.getByText("Not linked to a verified weighing scale.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the weighing scale register" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to scale" })).toHaveCount(0);
  await page.getByRole("tab", { name: "PLU list" }).click();
  await expect(page.getByText("The PLU list is held back")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // Linked to the register entry: never loaded, and its list carries the SKU at the till's price.
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await choose(page, "Weighing scale register entry", serialNo);
  await dialog.getByRole("button", { name: "Save the scale" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await page.getByRole("tab", { name: "Details" }).click();
  await expect(page.getByText(`Verification ${verificationNo}, valid until`)).toBeVisible();
  await expect(page.getByText("Send it today's list")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByRole("button", { name: "Send to scale" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("tab", { name: "PLU list" }).click();
  await page.getByPlaceholder("Search PLU, SKU or name").fill(pluCode);
  const plus = page.getByRole("table", { name: `PLUs for ${code}` });
  const row = plus.getByRole("row").filter({ hasText: pluCode });
  await expect(row).toContainText("৳60.00 each", { timeout: ROUND_TRIP_MS });
  await expect(row).toContainText(name);

  // The SKU's scale label, set on its product page.
  await page.goto(`/products/${product.id}?tab=variants`);
  await page.getByRole("button", { name: `Actions for ${name}` }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("menuitem", { name: "Scale label" }).click();
  const label = page.getByRole("dialog");
  await label.getByLabel("Name on the label").fill(LABEL_NAME);
  await label.getByLabel("Tare (g)").fill(TARE_GRAMS);
  await label.getByLabel("Use by (days)").fill(USE_BY_DAYS);
  await label.getByRole("button", { name: "Save the label" }).click();
  await expect(page.getByText("Scale label saved")).toBeVisible({ timeout: ROUND_TRIP_MS });

  // Back on the scale: the new label in its list and in the PLU file.
  await page.goto(scalePage);
  await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.getByRole("tab", { name: "PLU list" }).click();
  await page.getByPlaceholder("Search PLU, SKU or name").fill(pluCode);
  await expect(row).toContainText(LABEL_NAME, { timeout: ROUND_TRIP_MS });
  await expect(row).toContainText(`${TARE_GRAMS} g`);
  await expect(row).toContainText(`${USE_BY_DAYS} days`);
  await page.getByRole("button", { name: "Send to scale" }).click();
  const send = page.getByRole("dialog", { name: `Send to ${code}` });
  const download = page.waitForEvent("download");
  await send.getByRole("button", { name: "Download the PLU file" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`scale-${code}-plu.csv`);
  const csv = readFileSync(await file.path(), "utf8");
  expect(csv).toContain(LABEL_NAME);
  expect(csv).toContain(pluCode);

  // A load that says the scale holds today's list must hold all of it.
  const count = send.getByLabel("PLUs on the scale now");
  const listed = await count.inputValue();
  await count.fill("0");
  await send.getByRole("button", { name: "Record the load" }).click();
  await expect(send.getByText("if the scale holds a different number")).toBeVisible();

  // A failed load, with its reason.
  await choose(page, "Result", "Failed: the scale did not take it");
  await send.getByRole("button", { name: "Record the load" }).click();
  await expect(send.getByText("Say why the load failed")).toBeVisible();
  await send.getByLabel("What went wrong").fill(FAILURE);
  await send.getByRole("button", { name: "Record the load" }).click();
  await expect(page.getByText("Failed load recorded")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Last load failed", { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("tab", { name: "Details" }).click();
  await expect(page.getByText("Its last load failed")).toBeVisible();
  await expect(page.getByText(`${FAILURE}. It prints the prices`)).toBeVisible();

  // Then a good one: up to date, both in the load history.
  await page.getByRole("button", { name: "Send to scale" }).click();
  await expect(send.getByLabel("PLUs on the scale now")).toHaveValue(listed);
  await send.getByRole("button", { name: "Record the load" }).click();
  await expect(page.getByText(`${code} holds today's list`)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("Up to date", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("tab", { name: "Loads" }).click();
  const loads = page.getByRole("table", { name: `Loads reported for ${code}` });
  await expect(loads.getByRole("row").filter({ hasText: "Loaded" })).toHaveCount(1, {
    timeout: ROUND_TRIP_MS,
  });
  const failed = loads.getByRole("row").filter({ hasText: FAILURE });
  await expect(failed).toContainText("Failed");
  await expect(failed).toContainText("Back office (file imported by hand)");

  // The list finds it as up to date.
  await page.goto("/inventory/label-scales");
  await page.getByPlaceholder("Search code or name").fill(code);
  const listRow = page
    .getByRole("table", { name: "Label scales" })
    .getByRole("row")
    .filter({ hasText: code });
  await expect(listRow).toContainText("Up to date", { timeout: ROUND_TRIP_MS });
});
