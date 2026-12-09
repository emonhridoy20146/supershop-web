import { expect, test, type Page } from "@playwright/test";
import type { StoreBranchDto, StoreProductCardDto } from "@supershop/shared";
import { apiOf, PIXEL_PNG, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E20 part 2 (ADS-01, D-224): a supplier's ads are drafted and booked in the back office.
 * A display booking priced per 1,000 plays becomes a playlist that cannot be edited directly, and
 * is cancelled. A sponsored-product booking shows its product, marked Sponsored, in the shop's
 * search for its word; a tap on it is counted against the served view; cancelled, it is gone.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; bookings are business-wide data");
test.beforeEach(requirePassword);

const BOOKINGS = "/marketing/ad-bookings";
const BASE36 = 36;
const CODE_CHARS = 6;
const SHORTEST_SECONDS = 3;
const TOP_PRIORITY = 100;
const STORE_PAGE = 50;
const CANCEL_REASON = "The supplier moved the campaign to next month";

const stamp = () => Date.now().toString(BASE36).toLowerCase().slice(-CODE_CHARS);

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, id: string, option: string) {
  await page.locator(`#${id}`).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Opens an async picker, searches and takes the first option that holds the text. */
async function pick(page: Page, id: string, text: string) {
  await page.locator(`#${id}`).click();
  await page.getByPlaceholder("Search…").last().fill(text);
  await page.getByRole("option").filter({ hasText: text }).first().click();
}

async function activeSupplier(page: Page): Promise<{ id: string; name: string }> {
  const api = apiOf(page, () => null);
  const [supplier] = await api.get<{ id: string; name: string }[]>(
    "/suppliers?status=active&pageSize=1&sort=name",
  );
  if (!supplier) throw new Error("No active supplier");
  return supplier;
}

async function draftCommon(page: Page, supplier: string, name: string, branch: string) {
  await page.goto(`${BOOKINGS}/new`);
  await expect(page.getByRole("heading", { name: "New ad booking" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText("Choose the supplier")).toBeVisible();
  await pick(page, "ab-supplier", supplier);
  await choose(page, "ab-branch", branch);
}

async function saveAndBook(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Save as draft" }).click();
  await page.waitForURL(
    (url) => url.pathname.startsWith(`${BOOKINGS}/`) && !url.pathname.endsWith("/new"),
    { timeout: ROUND_TRIP_MS },
  );
  const id = new URL(page.url()).pathname.slice(BOOKINGS.length + 1);
  await expect(page.getByText("Draft").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.getByRole("button", { name: "Book it" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Book it" }).click();
  await expect(page.getByText(" is booked")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Running now").first()).toBeVisible();
  return id;
}

async function cancelBooking(page: Page, id: string) {
  await page.goto(`${BOOKINGS}/${id}`);
  await headerAction(page, "Cancel booking");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill(CANCEL_REASON);
  await dialog.getByRole("button", { name: "Cancel booking" }).click();
  await expect(page.getByText(CANCEL_REASON)).toBeVisible({ timeout: ROUND_TRIP_MS });
}

test("a display booking per 1,000 plays becomes a playlist only the booking changes", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ branches: { id: string; name: string }[] }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("The owner has no branch");
  const supplier = await activeSupplier(page);
  const name = `E2E screen ad ${stamp()}`;

  await draftCommon(page, supplier.name, name, branch.name);
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText("Add at least one picture")).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "ad.png",
    mimeType: "image/png",
    buffer: PIXEL_PNG,
  });
  await page.getByLabel("Picture 1 title").fill("Soap brand");
  await page.getByLabel("Seconds").fill(String(SHORTEST_SECONDS));
  await choose(page, "ab-pricing", "Per 1,000 plays or views, up to a budget");
  await page.getByLabel("Budget").fill("600");
  await page.getByLabel("Rate per 1,000 plays").fill("120");
  await page.getByLabel("Rate per 1,000 plays").blur();
  await expect(page.getByText("The budget pays for 5,000 plays.")).toBeVisible();
  const id = await saveAndBook(page);
  await expect(page.getByText("৳120.00 per 1,000 plays, up to ৳600.00").first()).toBeVisible();

  try {
    // Its playlist plays the booking's pictures and refuses a direct change.
    await headerAction(page, "Its playlist");
    await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: FIRST_LOAD_MS });
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("change or cancel the booking instead")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
  } finally {
    await cancelBooking(page, id);
  }
  await expect(page.getByText("Cancelled").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Book it" })).toHaveCount(0);
});

test("a sponsored product shows, marked, in the shop's search until cancelled", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const [shop] = await api.get<StoreBranchDto[]>("/store/branches");
  test.skip(!shop, "No branch takes online orders in this database");
  if (!shop) return;
  const cards = await api.get<StoreProductCardDto[]>(
    `/store/catalog/products?branchId=${shop.id}&pageSize=${STORE_PAGE}`,
  );
  const card = cards.find((entry) => entry.variant.stock.state !== "out");
  test.skip(!card, "Nothing is in stock online");
  if (!card) return;
  const supplier = await activeSupplier(page);
  const word = `zq${stamp()}`;

  await draftCommon(page, supplier.name, `E2E sponsored ${word}`, shop.name);
  await choose(page, "ab-placement", "Sponsored products");
  await page.getByLabel("Fee for the period").fill("500");
  await page.getByLabel("Priority").fill(String(TOP_PRIORITY));
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText("Add at least one product")).toBeVisible();
  await pick(page, "ab-product", card.name);
  await expect(page.getByRole("list", { name: "Sponsored products" })).toContainText(card.name);
  await page.getByLabel("Search words").fill(word);
  const id = await saveAndBook(page);

  try {
    // A guest searching the word sees the product, marked Sponsored.
    const shopper = await (await browser.newContext()).newPage();
    await shopper.goto("/");
    const choice = shopper.getByRole("heading", { name: "Choose your shop" });
    const all = shopper.getByRole("heading", { name: "All products" });
    await expect(choice.or(all)).toBeVisible({ timeout: FIRST_LOAD_MS });
    if (await choice.isVisible())
      await shopper.getByRole("button").filter({ hasText: shop.name }).first().click();
    const search = shopper.getByRole("searchbox", { name: "Search products" });
    await search.fill(word);
    await search.press("Enter");
    const sponsored = shopper.getByRole("region", { name: "Sponsored" });
    await expect(sponsored.getByRole("link", { name: card.name })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(sponsored.getByText("Sponsored", { exact: true }).last()).toBeVisible();

    // Opening it reports the tap against the served view.
    const tap = shopper.waitForResponse(
      (response) =>
        response.url().endsWith("/store/ad-clicks") && response.request().method() === "POST",
    );
    await sponsored.getByRole("link", { name: card.name }).click();
    const tapped = (await (await tap).json()) as { data: { recorded: number } };
    expect(tapped.data.recorded).toBe(1);

    // Cancelled, it no longer shows.
    await cancelBooking(page, id);
    await shopper.goto(`/?q=${word}`);
    await expect(shopper.getByRole("heading", { name: "Results for" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(shopper.getByRole("region", { name: "Sponsored" })).toHaveCount(0);
    await shopper.context().close();
  } finally {
    const current = await api.get<{ status: string }>(`/ad-bookings/${id}`);
    if (current.status !== "cancelled")
      await api.post(`/ad-bookings/${id}/cancel`, { reason: CANCEL_REASON });
  }
});
