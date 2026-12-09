import { expect, test, type Page } from "@playwright/test";
import type { StoreSponsoredItemDto } from "@supershop/shared";
import { apiOf, portalSignIn, requirePassword, signIn, uuidv7 } from "./helpers";
import { sponsoredSetup } from "./sponsored-setup";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E20 part 3 (ADS-02, D-225): a sponsored-product booking priced per 1,000 views is
 * shown twice to the same shopper and tapped once in the shop; the second showing is a repeat
 * within the window and is excluded, not counted or billed (D-227). Its page shows the proof of play against the promise
 * and what is not billed yet; the supplier is billed (a tax invoice with its PDF), a second bill
 * with nothing new is refused, and the bill is cancelled. The supplier's portal user sees the
 * ad, its proof of play and the bill.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; bookings and bills are business-wide data");
test.beforeEach(requirePassword);

const BOOKINGS = "/marketing/ad-bookings";
const BASE36 = 36;
const CODE_CHARS = 6;
const PHONE_DIGITS = 6;
const TOP_PRIORITY = 100;
const BUDGET_PAISA = 50_000;
/** ৳1,000 per 1,000 views: each view costs ৳1.00. */
const RATE_PAISA = 100_000;
const PROMISED_VIEWS = 100;
const HTTP_OK = 200;
const CANCEL_REASON = "Billed the wrong supplier contact";
const BOOKING_CANCEL = "End of the test";

/**
 * The portal's change-password step: "/supplier/change-password?next=…" matches, "/supplier" does
 * not. https://regex101.com/?regex=%5C%2Fsupplier%5C%2Fchange-password&testString=%2Fsupplier%2Fchange-password
 */
const CHANGE_PASSWORD = /\/supplier\/change-password/u;

const REGISTER_PAGE = 100;

/** The register page (of REGISTER_PAGE rows, same order as the screen) that lists a document. */
async function pageHolding(
  api: ReturnType<typeof apiOf>,
  query: string,
  documentNumber: string,
): Promise<number> {
  const fetchPage = async (page: number): Promise<number> => {
    const batch = await api.get<{ documentNumber: string }[]>(
      `/vat/sales-register?${query}&page=${page}`,
    );
    if (batch.some((row) => row.documentNumber === documentNumber)) return page;
    if (batch.length < REGISTER_PAGE) throw new Error(`${documentNumber} is not in the register`);
    return fetchPage(page + 1);
  };
  return fetchPage(1);
}

const stamp = () => Date.now().toString(BASE36).toLowerCase().slice(-CODE_CHARS);
const dhakaToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

async function portalFirstSignIn(portal: Page, phone: string, temporary: string) {
  await portal.goto("/supplier/login");
  await portalSignIn(portal, phone, temporary);
  await expect(portal).toHaveURL(CHANGE_PASSWORD, { timeout: FIRST_LOAD_MS });
  const chosen = `Adverts-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal).not.toHaveURL(CHANGE_PASSWORD, { timeout: FIRST_LOAD_MS });
}

test("a booked ad's proof of play is billed to the supplier, cancelled, and seen in the portal", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, shop, card } = await sponsoredSetup(page);

  const code = stamp();
  const word = `zb${code}`;
  const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E Ads Supplier ${code}`,
  });
  const phone = `01766${Date.now().toString().slice(-PHONE_DIGITS)}`;
  const portalUser = await api.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: `E2E Ads ${code}`, phone },
  );
  if (!portalUser.temporaryPassword) throw new Error("No temporary password was made");

  const today = dhakaToday();
  const booking = await api.post<{ id: string; number: string }>("/ad-bookings", {
    id: uuidv7(),
    supplierId: supplier.id,
    branchId: shop.id,
    branchIds: [shop.id],
    name: `E2E billed ad ${code}`,
    placement: "sponsored_product",
    startsOn: today,
    endsOn: today,
    pricing: "per_thousand",
    amountPaisa: BUDGET_PAISA,
    ratePerThousandPaisa: RATE_PAISA,
    guaranteedUnits: PROMISED_VIEWS,
    priority: TOP_PRIORITY,
    productIds: [card.productId],
    slots: ["search"],
    keywords: [word],
  });
  await api.post(`/ad-bookings/${booking.id}/confirm`, { note: null });

  try {
    // The shop serves it twice for its word to the same visitor (this test's network address):
    // the first view counts and is tapped, the second is a repeat and is excluded (D-227).
    const served = `/store/sponsored?branchId=${shop.id}&slot=search&q=${word}`;
    const [first] = await api.get<StoreSponsoredItemDto[]>(served);
    await api.get<StoreSponsoredItemDto[]>(served);
    if (!first) throw new Error("The shop did not serve the sponsored product");
    await api.post("/store/ad-clicks", {
      clicks: [{ impressionId: first.impressionId, occurredAt: new Date().toISOString() }],
    });

    // Proof of play: one view against the hundred promised, one repeat excluded, one tap,
    // ৳1.00 not billed yet.
    await page.goto(`${BOOKINGS}/${booking.id}?tab=performance`);
    const proof = page.getByRole("tabpanel");
    const delivery = proof.getByRole("region", { name: "Delivery" });
    await expect(delivery.getByText("Views served")).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(delivery.getByText("1 view", { exact: true })).toBeVisible();
    await expect(delivery.getByText("1% of 100 views promised")).toBeVisible();
    await expect(delivery.getByText("Excluded (repeat views)").locator("..")).toContainText("1");
    await expect(delivery.getByText("100%", { exact: true })).toBeVisible();
    const charge = proof.getByRole("region", { name: "Charge" });
    await expect(charge.getByText("৳1.00").first()).toBeVisible();
    await expect(proof.getByRole("table", { name: "Delivered by branch" })).toContainText(
      shop.name,
    );

    // Bill it: a tax invoice for ৳1.00 before VAT, with its PDF.
    await page.getByRole("button", { name: "Bill it" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Not billed yet, up to today")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await dialog.getByLabel("Note").fill("December views");
    await dialog.getByRole("button", { name: "Issue the bill" }).click();
    await page.waitForURL((url) => url.pathname.startsWith("/accounting/ad-bills/"), {
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByText("Issued").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(page.getByText("1 view (delivered 0 to 1)")).toBeVisible();
    await expect(page.getByText("December views")).toBeVisible();
    const billUrl = page.url();
    const billNumber = (await page.getByRole("heading", { level: 1 }).innerText()).split(" · ")[0];
    if (!billNumber) throw new Error("The bill page has no number");

    // The VAT sales register lists the bill as an ad bill; its number opens the bill (D-227).
    // Today's register holds every e2e sale, and sorts by date only: find the bill's page first.
    const registerQuery = `branchId=${shop.id}&from=${today}&to=${today}&sort=businessDate&pageSize=${REGISTER_PAGE}`;
    const registerPage = await pageHolding(api, registerQuery, billNumber);
    await page.goto(`/vat/sales?${registerQuery}&page=${registerPage}`);
    const registerRow = page.getByRole("row").filter({ hasText: billNumber });
    await expect(registerRow.first()).toContainText("Ad bill", { timeout: FIRST_LOAD_MS });
    await registerRow.first().getByRole("link", { name: billNumber }).click();
    await page.waitForURL(billUrl, { timeout: FIRST_LOAD_MS });
    await expect(page.getByText("Issued").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
    const pdf = page.waitForResponse(
      (response) => response.url().endsWith("/pdf") && response.request().method() === "GET",
    );
    await page.getByRole("button", { name: "Invoice PDF" }).click();
    expect((await pdf).status()).toBe(HTTP_OK);

    // It is in Accounting → Ad bills and on the booking's Bills tab.
    await page.goto("/accounting/ad-bills");
    await expect(page.getByRole("link", { name: billNumber })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await page.goto(`${BOOKINGS}/${booking.id}?tab=bills`);
    await expect(page.getByRole("link", { name: billNumber })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });

    // Nothing more is delivered, so a second bill is refused.
    await page.getByRole("button", { name: "Bill it" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Issue the bill" }).click();
    await expect(page.getByRole("dialog").getByText("Not billed")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click();

    // The latest bill is cancelled, with a reason.
    await page.goto(billUrl);
    await headerAction(page, "Cancel bill");
    const cancel = page.getByRole("dialog");
    await cancel.getByLabel("Reason").fill(CANCEL_REASON);
    await cancel.getByRole("button", { name: "Cancel bill" }).click();
    await expect(page.getByText(CANCEL_REASON)).toBeVisible({ timeout: ROUND_TRIP_MS });

    // The supplier's portal user sees the ad, its proof of play and the cancelled bill.
    const portal = await (await browser.newContext()).newPage();
    await portalFirstSignIn(portal, phone, portalUser.temporaryPassword);
    await portal.getByRole("link", { name: "Ads", exact: true }).first().click();
    await expect(portal.getByRole("heading", { name: "Ads" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await portal.getByRole("link", { name: booking.number }).first().click();
    await expect(portal.getByRole("heading", { name: "Proof of play" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(
      portal.getByRole("region", { name: "Delivery" }).getByText("1 view", { exact: true }),
    ).toBeVisible({ timeout: FIRST_LOAD_MS });
    const bills = portal.getByRole("region", { name: "Bills for this ad" });
    await expect(bills.getByText(billNumber).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(bills.getByText("Cancelled").first()).toBeVisible();
    await portal.getByRole("link", { name: "Ad bills", exact: true }).first().click();
    const portalPdf = portal.waitForResponse(
      (response) => response.url().endsWith("/pdf") && response.request().method() === "GET",
    );
    await portal
      .getByRole("button", { name: `Invoice PDF ${billNumber}` })
      .first()
      .click();
    expect((await portalPdf).status()).toBe(HTTP_OK);
    await portal.context().close();
  } finally {
    const current = await api.get<{ status: string }>(`/ad-bookings/${booking.id}`);
    if (current.status !== "cancelled")
      await api.post(`/ad-bookings/${booking.id}/cancel`, { reason: BOOKING_CANCEL });
  }
});
