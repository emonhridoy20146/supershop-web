import { expect, test, type Page } from "@playwright/test";
import {
  declineLoyaltyOffer,
  openCounter,
  productWithStock,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";

/**
 * POS-33, POS-27 (D-195): the e-receipt from the counter through the customer display's QR page,
 * from the back office's sale page, and the rounding ledger of cash rounding and change kept.
 */

const ROUND_TRIP_MS = 20_000;
const FIRST_LOAD_MS = 60_000;
const TEST_MS = 240_000;
/** Length of a capture token (32 random bytes, base64url). */
const TOKEN_LENGTH = 43;
/** Most change a branch lets the counter keep in this test: ৳5.00. */
const KEEP_MAX_PAISA = 500;
/** Customer phones: 017 and eight digits. */
const PHONE_DIGITS = 8;
const PHONE_RANGE = 100_000_000;
/** A well-formed capture token that was never issued. */
const UNKNOWN_TOKEN = "A".repeat(TOKEN_LENGTH);

test.beforeAll(requirePassword);
// The POS is built for counters and tablets in landscape (05 §9), not phones.
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");

/** Sent, or the dev gateway's honest "not sent" (a spent SMS budget). */
function sentOrNot(page: Page, dialog: ReturnType<Page["getByRole"]>) {
  return page
    .getByText("Receipt link sent by SMS")
    .or(dialog.getByText("Not sent (SMS", { exact: false }));
}

test("the customer leaves a number on the display QR and the counter sends the receipt", async ({
  page,
  context,
}) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const { barcode } = await productWithStock(page);
  const scan = await openCounter(page);
  await scan.fill(barcode);
  await scan.press("Enter");
  await page.keyboard.press("F12");
  // Quick cash for exactly the total: "Exact ৳120.00" matches, "Add payment" does not.
  // https://regex101.com/?regex=%5EExact&testString=Exact%20%E0%A7%B3120.00
  await page.getByRole("button", { name: /^Exact/ }).click();
  const saleResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/sales") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Complete sale", exact: false }).click();
  const sale = ((await (await saleResponse).json()) as { data: { id: string } }).data;
  await expect(page.getByText("complete", { exact: false }).first()).toBeVisible();

  await page.getByRole("button", { name: "Send receipt" }).click();
  const dialog = page.getByRole("dialog", { name: "Send the receipt" });
  // Nothing typed and no customer on the bill: nowhere to send it.
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByText("Enter a mobile number or an e-mail address")).toBeVisible();

  const captureResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/pos/receipt-captures") &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Show a QR on the display" }).click();
  const capture = ((await (await captureResponse).json()) as { data: { token: string } }).data;
  await expect(dialog.getByText("Waiting for the customer", { exact: false })).toBeVisible();

  // The customer's phone opens the QR page.
  const phone = await context.newPage();
  await phone.goto(`/rc/${capture.token}`);
  await expect(phone.getByRole("heading", { name: "Get your receipt on your phone" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await phone.getByRole("button", { name: "SMS", exact: true }).click();
  await phone.getByRole("button", { name: "Send my receipt" }).click();
  await expect(phone.getByText("Enter your mobile number", { exact: false })).toBeVisible();
  await phone.getByLabel("Mobile number").fill("01712-345678");
  await phone.getByRole("button", { name: "Send my receipt" }).click();
  await expect(phone.getByRole("heading", { name: "Thank you" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  // A QR takes one answer.
  await phone.reload();
  await expect(phone.getByRole("heading", { name: "Thank you" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await phone.close();

  // The counter sees the answer and sends to it.
  await expect(sentOrNot(page, dialog)).toBeVisible({ timeout: ROUND_TRIP_MS });
  if (await dialog.isVisible()) await dialog.getByRole("button", { name: "Cancel" }).click();

  // The back office sends it again from the sale page.
  await page.goto(`/sales/${sale.id}`);
  const action = page.getByRole("button", { name: "Send e-receipt" });
  await expect(action.or(page.getByRole("button", { name: "More actions" })).first()).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  if (await action.isVisible()) await action.click();
  else {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Send e-receipt" }).click();
  }
  const send = page.getByRole("dialog", { name: "Send the e-receipt" });
  await send.getByRole("button", { name: "Send" }).click();
  await expect(send.getByText("Enter a mobile number or an e-mail address")).toBeVisible();
  await send.getByLabel("Mobile number").fill("01712-345678");
  await send.locator("#e-receipt-channel").click();
  await page.getByRole("option", { name: "SMS", exact: true }).click();
  await send.getByRole("button", { name: "Send" }).click();
  await expect(sentOrNot(page, send)).toBeVisible({ timeout: ROUND_TRIP_MS });
});

test("an unknown QR link does not open, and the rounding ledger lists by kind", async ({
  page,
}) => {
  test.setTimeout(TEST_MS);
  await page.goto(`/rc/${UNKNOWN_TOKEN}`);
  await expect(page.getByRole("heading", { name: "This code does not open" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });

  await signIn(page);
  await page.goto("/shifts/rounding");
  await expect(page.getByRole("heading", { name: "Rounding and change kept" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByRole("table", { name: "Rounding ledger" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
});

test("part of the change is kept in the customer's wallet and shows on the bill and the ledger", async ({
  page,
}) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const { api, barcode, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/pos.changeCreditEnabled", { value: true, branchId });
  await api.put("/settings/pos.changeCreditMaxPaisa", { value: KEEP_MAX_PAISA, branchId });
  const phone = `017${String(Math.floor(Math.random() * PHONE_RANGE)).padStart(PHONE_DIGITS, "0")}`;
  await api.post("/customers", { id: uuidv7(), name: `E2E change ${Date.now()}`, phone });

  const scan = await openCounter(page);
  await scan.fill(barcode);
  await scan.press("Enter");
  await page.keyboard.press("F12");
  // Without a customer the counter says where the change could go.
  await page.locator("#pos-pay-amount").fill("70");
  await page.getByRole("button", { name: "Add payment" }).click();
  await expect(page.getByText("Attach the customer to keep small change")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Attach the customer to keep small change")).toBeHidden();

  await page.keyboard.press("F3");
  await page.getByLabel("Mobile number or customer code").fill(phone);
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByText("is on the bill", { exact: false }).first()).toBeVisible();
  await declineLoyaltyOffer(page);
  await page.keyboard.press("F12");
  await page.locator("#pos-pay-amount").fill("70");
  await page.getByRole("button", { name: "Add payment" }).click();
  await page.getByRole("radio", { name: "Keep in wallet" }).click();
  // ৳10.00 change; at most ৳5.00 may be kept.
  await expect(page.getByLabel("Amount kept")).toHaveValue("5.00");
  await page.getByLabel("Amount kept").fill("6");
  await expect(page.getByText("At most ৳5.00 may be kept", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete sale", exact: false })).toBeDisabled();
  await page.getByLabel("Amount kept").fill("5");
  await expect(page.getByText("Hand back ৳5.00 in cash")).toBeVisible();
  const saleResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/sales") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Complete sale", exact: false }).click();
  const sale = ((await (await saleResponse).json()) as { data: { id: string } }).data;
  await expect(page.getByText("complete", { exact: false }).first()).toBeVisible();

  await page.goto(`/sales/${sale.id}`);
  await page.getByRole("tab", { name: "Payments" }).click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("Change kept in the wallet")).toBeVisible();
  await expect(page.getByText("Change handed back")).toBeVisible();

  await page.goto("/shifts/rounding?kind=change_to_wallet");
  await expect(page.getByRole("table", { name: "Rounding ledger" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByRole("table", { name: "Rounding ledger" })).toContainText("৳5.00");
});
