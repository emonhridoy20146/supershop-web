import { expect, test, type Page } from "@playwright/test";
import type { OrderScheduleDto, StoreBranchDto } from "@supershop/shared";
import {
  apiLogMark,
  productWithStock,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.19 on 7.10, scheduled orders (ONL-17, D-172): a signed-in shopper turns the cart into a
 * fortnightly order (the form refuses it without a name), skips and un-skips the next one,
 * pauses and resumes it, and renames it; the back office finds it, pauses it with a reason and
 * stops it for good, and the shopper sees it stopped.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one shopper's schedule is enough");
test.beforeEach(requirePassword);

const FEE_PAISA = 3_000;
const PHONE_DIGITS = 7;
const STAMP_DIGITS = 6;
const SCHEDULE_PAGE_PATH = "/my-account/schedules/";

/** Signs a new shopper in with the code from the development SMS log. */
async function shopperSignIn(shopper: Page, phone: string) {
  await shopper.goto("/sign-in?next=%2F");
  await shopper.getByLabel("Mobile number").fill(phone);
  const from = apiLogMark();
  await shopper.getByRole("button", { name: "Send me a code" }).click();
  await expect(shopper.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
  await shopper.getByRole("button", { name: "Sign in" }).click();
  await shopper.waitForLoadState("networkidle");
}

test("a shopper keeps a regular order and the shop can stop it", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const area = `E2E regular ${stamp}`;
  const title = `Fortnightly E2E ${stamp}`;
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: FEE_PAISA,
    minOrderPaisa: 0,
  });
  const branches = await api.get<StoreBranchDto[]>("/store/branches");
  const branchName = branches.find((branch) => branch.id === branchId)?.name ?? "";
  const [product] = await api.get<{ slug: string }[]>(
    `/products?q=${encodeURIComponent(name)}&pageSize=1`,
  );

  const shopperContext = await browser.newContext();
  let scheduleId = "";
  try {
    const shopper = await shopperContext.newPage();
    await shopperSignIn(shopper, `0179${String(Date.now()).slice(-PHONE_DIGITS)}`);
    await shopper.goto(`/p/${product?.slug ?? ""}`);
    const choose = shopper.getByRole("heading", { name: "Choose your shop" });
    if (await choose.isVisible().catch(() => false))
      await shopper.getByRole("button").filter({ hasText: branchName }).first().click();
    await shopper
      .getByRole("button", { name: `Add ${name} to the cart` })
      .first()
      .click();

    // From the cart: the same basket every two weeks, to the door.
    await shopper.goto("/cart");
    await shopper.getByRole("link", { name: "Order these regularly" }).click();
    await expect(shopper.getByRole("heading", { name: "Set up a regular order" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(shopper.getByRole("list", { name: "Products in the order" })).toContainText(name);
    await shopper.getByRole("button", { name: "Set up the regular order" }).click();
    await expect(shopper.locator("#schedule-name-error")).toHaveText(
      "Give it a name, e.g. Weekly groceries",
    );
    await shopper.locator("#schedule-name").fill(title);
    await shopper.getByRole("radio", { name: "Every two weeks" }).check();
    await shopper.getByLabel("House and road").fill("House 11, Road 3");
    await shopper.getByLabel("Area or union").fill(area);
    await shopper.getByRole("button", { name: "Set up the regular order" }).click();
    await shopper.waitForURL(
      (url) => url.pathname.startsWith(SCHEDULE_PAGE_PATH) && !url.pathname.endsWith("/new"),
      { timeout: ROUND_TRIP_MS },
    );
    await expect(shopper.getByRole("heading", { name: title })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    scheduleId = new URL(shopper.url()).pathname.split("/").pop() ?? "";
    await expect(shopper.getByText("Every two weeks on", { exact: false })).toBeVisible();
    await expect(shopper.getByText("Active", { exact: true })).toBeVisible();
    await expect(shopper.getByText("Nothing placed yet")).toBeVisible();

    // Skip the next one, change their mind, pause and resume.
    await shopper.getByRole("button", { name: "Skip the next order" }).click();
    await expect(
      shopper.getByText("You skipped it; the one after is placed as usual."),
    ).toBeVisible();
    await shopper.getByRole("button", { name: "Do not skip the next order" }).click();
    await expect(shopper.getByRole("button", { name: "Skip the next order" })).toBeVisible();
    await shopper.getByRole("button", { name: "Pause" }).click();
    await expect(shopper.getByText("Paused", { exact: true }).first()).toBeVisible();
    await shopper.getByRole("button", { name: "Resume" }).click();
    await expect(shopper.getByText("Active", { exact: true })).toBeVisible();

    // Renamed through the same form.
    await shopper.getByRole("button", { name: "Change" }).click();
    await shopper.locator("#schedule-name").fill(`${title} changed`);
    await shopper.getByRole("button", { name: "Save changes" }).click();
    await expect(shopper.getByRole("heading", { name: `${title} changed` })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await shopper.goto("/my-account");
    await expect(shopper.getByRole("list", { name: "Regular orders" })).toContainText(
      `${title} changed`,
    );

    // The back office finds it, pauses it with a reason, then stops it.
    await page.goto("/online-orders/schedules");
    await page.getByRole("searchbox").first().fill(title);
    // The search updates the address after a pause; open the row once the list has settled.
    await expect(page.getByText("1–1 of 1")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await page.getByText(`${title} changed`).first().click();
    await expect(page.getByRole("heading", { name: `${title} changed` })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reason").fill("Customer asked by phone");
    await dialog.getByRole("button", { name: "Pause" }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(async () => (await api.get<OrderScheduleDto>(`/order-schedules/${scheduleId}`)).status)
      .toBe("paused");
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Stop for good" }).click();
    await dialog.getByLabel("Reason").fill("Customer moved away");
    await dialog.getByRole("button", { name: "Stop for good" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();

    // The shopper sees it stopped, with nothing left to do.
    await shopper.goto(`${SCHEDULE_PAGE_PATH}${scheduleId}`);
    await expect(shopper.getByText("Cancelled", { exact: true })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(shopper.getByRole("button", { name: "Pause" })).toHaveCount(0);
  } finally {
    await shopperContext.close();
  }
});
