import { expect, test, type Page } from "@playwright/test";
import type { PaymentIntentDto } from "@supershop/shared";
import { requirePassword, uuidv7 } from "./helpers";
import {
  LONG_TEST_MS,
  payLinkOf,
  payWithBkash,
  placePhoneOrderPayingOnline,
  setUp,
  takaText,
} from "./online-payment-flow";

/**
 * A refund's page: "/payments/online/refunds/0192f6a0-…" (a UUID) matches, ".../refunds" does not.
 * https://regex101.com/?regex=%5C%2Fpayments%5C%2Fonline%5C%2Frefunds%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
const REFUND_PAGE = /\/payments\/online\/refunds\/[0-9a-f-]{36}$/;
/**
 * A settlement's page: "/payments/online/settlements/0192f6a0-…" matches, ".../new" does not.
 * https://regex101.com/?regex=%5C%2Fpayments%5C%2Fonline%5C%2Fsettlements%5C%2F%5B0-9a-f-%5D%7B36%7D%24
 */
const SETTLEMENT_PAGE = /\/payments\/online\/settlements\/[0-9a-f-]{36}$/;
/**
 * A refund done or on its way: "Refunded" and "Sent, waiting for the gateway" match, "Failed"
 * does not. https://regex101.com/?regex=Refunded%7CSent%2C%20waiting%20for%20the%20gateway
 */
const REFUND_UNDER_WAY = /Refunded|Sent, waiting for the gateway/;

/**
 * Task 7.19, back office of online payments (INT-01, PAY-07, D-170): a phone order paid online
 * with the development bKash shows in the payments list; part of it is refunded through the
 * gateway; the gateway's payout is keyed by pasting its lines (the payment and one line we do not
 * know), matched, and posted with the unknown line accepted; reconciliation shows bKash.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one paid order is enough");
test.beforeEach(requirePassword);

/** ৳10 back of the order. */
const REFUND_PAISA = 1_000;
/** The gateway's fee on the payment, and a ৳5 line that is not ours. */
const FEE_PAISA = 150;
const UNKNOWN_PAISA = 500;
const OPENING_PAISA = 0;
const STAMP_DIGITS = 6;

/** Waits for a dialog to close, so the page behind it can be found by role again. */
const noDialog = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);

test("refund, settle and reconcile a gateway payment", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  const { api, branchId } = setup;
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  try {
    const orderId = await placePhoneOrderPayingOnline(page, setup);
    await payWithBkash(browser, await payLinkOf(setup, orderId));
    const [intent] = await api.get<PaymentIntentDto[]>(
      `/online-payments/intents?orderId=${orderId}&status=paid`,
    );
    if (!intent?.transactionId) throw new Error("The order's payment is not paid");

    // The list finds it; its page offers the refund.
    await page.goto("/payments/online?provider=bkash&status=paid");
    await expect(page.getByRole("heading", { name: "Online payments" })).toBeVisible();
    await page.getByText(intent.reference).first().click();
    await expect(page.getByRole("heading", { name: intent.reference })).toBeVisible();
    await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Refund" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Amount").fill(takaText(intent.amountPaisa + 1));
    await dialog.getByLabel("Reason").fill("E2E: one item was short");
    await dialog.getByRole("button", { name: "Refund" }).click();
    await expect(dialog.getByText("More than is left to refund")).toBeVisible();
    await dialog.getByLabel("Amount").fill(takaText(REFUND_PAISA));
    await dialog.getByRole("button", { name: "Refund" }).click();
    await noDialog(page);
    await expect(page).toHaveURL(REFUND_PAGE);
    await expect(page.getByText("Refunded by staff").first()).toBeVisible();
    await expect(page.getByText(REFUND_UNDER_WAY).first()).toBeVisible();

    await page.getByRole("link", { name: "Open the payment" }).click();
    await expect(page.getByText("Partly refunded").first()).toBeVisible();
    await page.getByRole("tab", { name: "Refunds (1)" }).click();
    await expect(page.getByRole("list", { name: "Refunds" })).toBeVisible();

    // The payout: the payment less its fee, and a line that is not ours.
    const bank = await api.post<{ id: string; name: string }>("/cash-accounts", {
      id: uuidv7(),
      type: "bank",
      name: `E2E Gateway Bank ${stamp}`,
      branchId: null,
      bankName: "Test Bank",
      accountNo: `GW-${stamp}`,
      openingBalancePaisa: OPENING_PAISA,
    });
    const reference = `E2E-STL-${stamp}`;
    const unknown = `E2E-UNKNOWN-${stamp}`;
    await page.goto("/payments/online/settlements/new");
    await expect(page.getByRole("heading", { name: "New gateway settlement" })).toBeVisible();
    await page.locator("#op-provider").click();
    await page.getByRole("option", { name: "bKash" }).click();
    await page.getByLabel("Settlement reference").fill(reference);
    await page.locator("#op-account").click();
    await page.getByRole("option", { name: `${bank.name} · company` }).click();
    await page.getByRole("button", { name: "Paste lines" }).click();
    await page
      .getByRole("dialog")
      .getByLabel("Rows")
      .fill(
        [
          "Transaction\tAmount\tFee",
          `${intent.transactionId}\t${takaText(intent.amountPaisa)}\t${takaText(FEE_PAISA)}`,
          `${unknown}\t${takaText(UNKNOWN_PAISA)}\t0`,
        ].join("\n"),
      );
    await page.getByRole("button", { name: "Add the lines" }).click();
    await noDialog(page);
    const net = intent.amountPaisa - FEE_PAISA + UNKNOWN_PAISA;
    await expect(
      page.getByLabel("Totals of the lines").getByText("2", { exact: true }),
    ).toBeVisible();
    // The paste says what it added beside the lines, not in a toast over the form's buttons.
    await expect(
      page.getByRole("status").filter({ hasText: "2 lines added; row 1 skipped" }),
    ).toBeVisible();

    // A wrong net is caught before saving.
    await page.getByLabel("Net paid in").fill("1");
    await page.getByRole("button", { name: "Save and match" }).click();
    await expect(page.getByText("Does not equal the lines' amounts less their fees")).toBeVisible();
    await page.getByLabel("Net paid in").fill(takaText(net));
    await page.getByRole("button", { name: "Save and match" }).click();
    await expect(page).toHaveURL(SETTLEMENT_PAGE);
    await expect(page.getByText("Draft").first()).toBeVisible();

    // Only the line to check shows first; all of them on request.
    const lines = page.getByRole("table", { name: "Settlement lines" });
    await expect(lines.getByText("Not found in our records")).toBeVisible();
    await expect(lines.getByText("Payment matched")).toHaveCount(0);
    await page.getByRole("switch", { name: "Only the lines to check" }).click();
    await expect(lines.getByText("Payment matched")).toBeVisible();

    await page.getByRole("button", { name: "Post", exact: true }).click();
    const post = page.getByRole("dialog");
    await post.getByRole("button", { name: "Post settlement" }).click();
    await expect(post.getByText("Lines still need checking")).toBeVisible();
    await post.getByRole("switch", { name: "Post the lines that do not match" }).click();
    await post.getByLabel("Note").fill("E2E: the gateway's own test line");
    await post.getByRole("button", { name: "Post settlement" }).click();
    await noDialog(page);
    await expect(page.getByText("Posted").first()).toBeVisible();
    await page.getByRole("tab", { name: "Details" }).click();
    await expect(page.getByRole("link", { name: "Open the entry" })).toBeVisible();

    // Reconciliation lists bKash for the period.
    await page.goto("/payments/online/reconciliation");
    await expect(page.getByRole("heading", { name: "Gateway reconciliation" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "bKash" })).toBeVisible();
  } finally {
    await api.put("/settings/payments.onlineGateways", { value: [], branchId });
  }
});

test("the gateways and the Bangla QR merchant are set on the rules page", async ({ page }) => {
  const setup = await setUp(page);
  const { api } = setup;
  try {
    await page.goto("/settings/rules");
    const gateways = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Online payment gateways", { exact: true }) });
    await gateways.getByRole("checkbox", { name: "Nagad" }).check();
    await gateways.getByRole("button", { name: "Save" }).click();
    await expect(gateways.getByRole("button", { name: "Save" })).toBeDisabled();

    const qr = page
      .getByRole("listitem")
      .filter({ has: page.getByText("Dynamic Bangla QR merchant account", { exact: true }) });
    await qr.getByRole("switch", { name: "Show a dynamic QR with the bill amount" }).click();
    await qr.getByLabel("Merchant name").fill("E2E Shop");
    await qr.getByLabel("City").fill("Rajshahi");
    await qr.getByLabel("Merchant id").fill("E2EM12345");
    await qr.getByLabel("Acquirer id (GUID)").fill("bd.com.e2e");
    await qr.getByLabel("Category code (MCC)").fill("54");
    await qr.getByRole("button", { name: "Save" }).click();
    await expect(qr.getByText("Category code: Four digits")).toBeVisible();
    await qr.getByLabel("Category code (MCC)").fill("5411");
    await qr.getByRole("button", { name: "Save" }).click();
    await expect(qr.getByRole("button", { name: "Save" })).toBeDisabled();

    await page.reload();
    await expect(gateways.getByRole("checkbox", { name: "Nagad" })).toBeChecked();
    await expect(
      qr.getByRole("switch", { name: "Show a dynamic QR with the bill amount" }),
    ).toBeChecked();
    await expect(qr.getByLabel("Merchant id")).toHaveValue("E2EM12345");
  } finally {
    await api.put("/settings/payments.onlineGateways", { value: [] });
    await api.put("/settings/payments.banglaQrMerchant", { value: null });
    await api.put("/settings/payments.onlineGateways", {
      value: [],
      branchId: setup.branchId,
    });
  }
});
