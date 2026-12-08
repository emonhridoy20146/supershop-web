import { expect, test } from "@playwright/test";
import { apiLogMark, requirePassword, smsLinkAfter } from "./helpers";
import {
  FIRST_LOAD_MS,
  LONG_TEST_MS,
  payWithBkash,
  placePhoneOrderPayingOnline,
  ROUND_TRIP_MS,
  setUp,
} from "./online-payment-flow";

/**
 * Task 7.E9, PAY-12 (D-204): a phone order to be paid online. Staff send its pay link again by
 * SMS to another payer (a relative paying for it) with three more hours to pay; the payer opens
 * the link from that SMS and pays by the development bKash; the order shows it paid. The rules
 * page shows the branch's payment link channels.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one paid order is enough");
test.beforeEach(requirePassword);

const PAYER_DIGITS = 8;

test("staff send the pay link again to another payer, who pays from the SMS", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  const { api, branchId } = setup;
  const payer = `0185${String(Date.now()).slice(-PAYER_DIGITS + 1)}`;
  try {
    const orderId = await placePhoneOrderPayingOnline(page, setup);
    await page.goto(`/online-orders/${orderId}`);
    await page.getByRole("button", { name: "Send the pay link" }).click({ timeout: FIRST_LOAD_MS });
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Another payer's mobile").fill("12345");
    await dialog.getByRole("button", { name: "Send the link" }).click();
    await expect(dialog.getByText("Enter a Bangladesh mobile number")).toBeVisible();
    await dialog.getByLabel("Another payer's mobile").fill(payer);
    await dialog.getByText("SMS only", { exact: true }).click();
    await dialog.locator("#pl-extend").click();
    await page.getByRole("option", { name: "At least 3 hours from now" }).click();
    const from = apiLogMark();
    await dialog.getByRole("button", { name: "Send the link" }).click();
    await expect(dialog.getByRole("heading", { name: "Pay link sent" })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(dialog.getByText("Pay link sent by SMS to")).toBeVisible();
    await expect(dialog.getByLabel("Pay link")).toHaveValue(/\/pay\//);
    await dialog.getByRole("button", { name: "Done" }).click();

    // The payer pays from the link in their SMS.
    await payWithBkash(browser, await smsLinkAfter(from, payer, "/pay/"));
    await page.reload();
    await expect(page.getByText("Paid online", { exact: true }).first()).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByRole("button", { name: "Send the pay link" })).toHaveCount(0);

    // The branch's channels on the rules page.
    await page.goto("/settings/rules#rules-payments");
    await expect(page.getByText("Payment link channels").first()).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    const channels = page.getByRole("group", { name: "Payment link channels, in the order tried" });
    await expect(channels.getByRole("checkbox", { name: "1. WhatsApp" })).toBeChecked();
    await expect(channels.getByRole("checkbox", { name: "2. SMS" })).toBeChecked();
  } finally {
    await api.put("/settings/payments.onlineGateways", { value: [], branchId });
  }
});
