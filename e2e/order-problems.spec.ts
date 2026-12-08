import { expect, test } from "@playwright/test";
import type { OrderDto, OrderProblemDto } from "@supershop/shared";
import {
  apiLogMark,
  apiOf,
  doorCodeAfter,
  PIXEL_PNG,
  productWithStock,
  requirePassword,
  shopperSignIn,
  signIn,
  uuidv7,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E12 ONL-24 (D-207): a customer reports a problem with a delivered order, with a photo; staff
 * find it under Problem reports and on the order, approve fewer units than reported as wallet
 * credit (the return and the credit are shown), and reject a second report with a reason.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one delivered order is enough");
test.beforeEach(requirePassword);

const FEE_PAISA = 3_000;
const ORDERED_MILLI = 3_000;
const REPORTED_MILLI = 2_000;
const MISSING_MILLI = 1_000;
const STAMP_DIGITS = 6;
const CREATED = 201;
const REPORTS = 2;

test("a reported problem is approved for fewer units, another is rejected", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{ user: { id: string } }>("/auth/me");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const area = `E2E problem ${stamp}`;
  const phone = `01744${stamp}`;
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.riderCashLimitPaisa", { value: 0, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: FEE_PAISA,
    minOrderPaisa: 0,
  });
  const placed = await api.post<OrderDto>("/orders", {
    id: uuidv7(),
    branchId,
    source: "phone",
    customer: { phone, name: "E2E Problem" },
    fulfilment: "delivery",
    speed: "next_day",
    address: { line: "House 4", area },
    paymentMethod: "cod",
    lines: [{ variantId, qtyMilli: ORDERED_MILLI }],
  });
  await api.post(`/orders/${placed.id}/confirm`, {});
  await api.post(`/orders/${placed.id}/start-picking`, {});
  await api.post(`/orders/${placed.id}/pick`, {
    lines: placed.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
  });
  await api.post(`/orders/${placed.id}/pack`, {});
  await api.post(`/orders/${placed.id}/assign`, { userId: me.user.id });
  const sent = apiLogMark();
  await api.post(`/orders/${placed.id}/dispatch`, {});
  const code = await doorCodeAfter(sent, phone);
  const out = await api.get<OrderDto>(`/orders/${placed.id}`);
  await api.post(`/orders/${placed.id}/deliver`, { codCollectedPaisa: out.codDuePaisa, otp: code });
  const itemId = placed.items[0]?.id;
  if (!itemId) throw new Error("The order has no item");

  // The customer reports two broken units with a photo, then one missing unit.
  const customer = await browser.newContext();
  const shopper = await customer.newPage();
  const damaged = uuidv7();
  const missing = uuidv7();
  try {
    await shopperSignIn(shopper, phone);
    const origin = new URL(shopper.url()).origin;
    const upload = await shopper.request.fetch(`${origin}/api/v1/files`, {
      method: "POST",
      headers: { Origin: origin, "X-Client": "web" },
      multipart: {
        purpose: "order_problem_photo",
        file: { name: "broken.png", mimeType: "image/png", buffer: PIXEL_PNG },
      },
    });
    expect(upload.status(), await upload.text()).toBe(CREATED);
    const photoId = ((await upload.json()) as { data: { id: string } }).data.id;
    const store = apiOf(shopper, () => null);
    await store.post<OrderProblemDto>(`/store/orders/${placed.id}/problems`, {
      id: damaged,
      lines: [{ itemId, qtyMilli: REPORTED_MILLI, kind: "damaged" }],
      note: "Two arrived crushed",
      photoFileIds: [photoId],
      remedy: "refund",
    });
    await store.post<OrderProblemDto>(`/store/orders/${placed.id}/problems`, {
      id: missing,
      lines: [{ itemId, qtyMilli: MISSING_MILLI, kind: "missing" }],
      note: "One bag of it never came",
      remedy: "wallet",
    });
  } finally {
    await customer.close();
  }

  // Staff find both under Problem reports, still to decide.
  await page.goto("/online-orders");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Problem reports" }).click();
  await page.waitForURL((url) => url.pathname === "/online-orders/problems");
  await expect(page.getByRole("heading", { name: "Problem reports" })).toBeVisible();
  const rows = page.getByRole("row").filter({ hasText: placed.number });
  await expect(rows).toHaveCount(REPORTS, { timeout: FIRST_LOAD_MS });

  // The order shows them too.
  await page.goto(`/online-orders/${placed.id}`);
  const card = page.getByRole("list", { name: "Problems reported" });
  await expect(card.getByRole("listitem")).toHaveCount(REPORTS, { timeout: FIRST_LOAD_MS });

  // The damaged report: the photo is there; one unit is approved, as wallet credit.
  await page.goto(`/online-orders/problems/${damaged}`);
  await expect(page.getByRole("heading", { name: `Problem with ${placed.number}` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("“Two arrived crushed”")).toBeVisible();
  await expect(page.getByRole("img", { name: "Photo 1 from the customer" })).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  const approve = page.getByRole("dialog", { name: `Approve the report on ${placed.number}` });
  await expect(approve.getByLabel("Refund my money (asked for)")).toBeChecked();
  const units = approve.getByRole("textbox").first();
  await expect(units).toHaveValue("2");
  await units.fill("5");
  await approve.getByRole("button", { name: "Approve" }).click();
  await expect(approve.getByText("At most 2, as reported")).toBeVisible();
  await units.fill("1");
  await approve.getByLabel("Credit my wallet").check();
  await approve.getByLabel("Note to the customer (optional)").fill("One was fine in the photo");
  await approve.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved. Added to your wallet.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("1 of 2 approved")).toBeVisible();
  await expect(
    page.getByText("Remedy: Credit my wallet (asked for: refund my money)"),
  ).toBeVisible();
  await expect(page.getByText("Added to your wallet", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the return" })).toBeVisible();

  // The missing report is rejected with a reason.
  await page.goto(`/online-orders/problems/${missing}`);
  await expect(page.getByRole("heading", { name: `Problem with ${placed.number}` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("The customer sent no photos.")).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Reject" }).click();
  const reject = page.getByRole("dialog", { name: `Reject the report on ${placed.number}` });
  await reject.getByRole("button", { name: "Reject" }).click();
  await expect(reject.getByText("Say why, the customer reads it")).toBeVisible();
  await reject.getByLabel("Reason").fill("The rider's photo shows three in the bag");
  await reject.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Rejected. The customer sees your reason.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(
    page
      .getByRole("tabpanel", { name: "Report" })
      .getByText("“The rider's photo shows three in the bag”"),
  ).toBeVisible();

  // Neither waits any more.
  await page.goto("/online-orders/problems");
  await expect(
    page.getByRole("row").nth(1).or(page.getByText("No report matches")).first(),
  ).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("row").filter({ hasText: placed.number })).toHaveCount(0, {
    timeout: FIRST_LOAD_MS,
  });
});
