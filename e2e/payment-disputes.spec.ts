import { expect, test, type Page } from "@playwright/test";
import type { PaymentIntentDto } from "@supershop/shared";
import { PIXEL_PNG, requirePassword } from "./helpers";
import {
  FIRST_LOAD_MS,
  LONG_TEST_MS,
  payLinkOf,
  payWithBkash,
  placePhoneOrderPayingOnline,
  ROUND_TRIP_MS,
  setUp,
  takaText,
} from "./online-payment-flow";

/**
 * Task 7.E9, PAY-11 (D-203): a payment paid by the development bKash is disputed by the payer.
 * Accounts record the chargeback from the payment's page, answer it with evidence, and lose part
 * of it; the loss is booked. The acquirer's settlement file, imported as CSV, carries the payment
 * and the chargeback debit, which matches the lost dispute. The Bangla QR outlets page lists each
 * branch's set-up.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one paid order is enough");
test.beforeEach(requirePassword);

/** The acquirer takes ৳5 back. */
const LOST_PAISA = 500;
const STAMP_DIGITS = 6;

const noDialog = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);

test("a dispute recorded, answered and lost, and the acquirer's file that takes it back", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  const { api, branchId } = setup;
  const caseReference = `CB${String(Date.now()).slice(-STAMP_DIGITS)}`;
  try {
    const orderId = await placePhoneOrderPayingOnline(page, setup);
    await payWithBkash(browser, await payLinkOf(setup, orderId));
    const [intent] = await api.get<PaymentIntentDto[]>(
      `/online-payments/intents?orderId=${orderId}&status=paid`,
    );
    if (!intent?.transactionId) throw new Error("The order's payment is not paid");

    // Recorded from the payment's page; the form checks before sending.
    await page.goto(`/payments/online/intents/${intent.id}`);
    await page.getByRole("button", { name: "Record a dispute" }).click({ timeout: FIRST_LOAD_MS });
    const record = page.getByRole("dialog");
    await record.getByRole("button", { name: "Record dispute" }).click();
    await expect(record.getByText("Enter the acquirer's case number")).toBeVisible();
    await expect(record.getByText("Choose what the payer says")).toBeVisible();
    await record.getByLabel("Case number").fill(caseReference);
    await record.locator("#pd-reason").click();
    await page.getByRole("option", { name: "Goods not received" }).click();
    await record.getByRole("button", { name: "Record dispute" }).click();
    await noDialog(page);
    await expect(page.getByRole("heading", { name: caseReference })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByText("Open", { exact: true }).first()).toBeVisible();

    // Answered with a file.
    await page.getByRole("tab", { name: "Answer (0 files)" }).click();
    await expect(page.getByText("Not answered yet")).toBeVisible();
    await page.getByRole("button", { name: "Answer", exact: true }).click();
    const answer = page.getByRole("dialog");
    await answer
      .getByLabel("Your answer")
      .fill("Delivered on time; the rider's proof is attached.");
    await answer.locator('input[type="file"]').setInputFiles({
      name: "delivery-proof.png",
      mimeType: "image/png",
      buffer: PIXEL_PNG,
    });
    await expect(answer.getByRole("list", { name: "Evidence files" })).toContainText(
      "delivery-proof.png",
      { timeout: ROUND_TRIP_MS },
    );
    await answer.getByRole("button", { name: "Save the answer" }).click();
    await noDialog(page);
    await expect(page.getByText("Answered, waiting for the acquirer").first()).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await page.getByRole("tab", { name: "Answer (1 file)" }).click();
    await expect(page.getByRole("list", { name: "Evidence" })).toContainText("delivery-proof.png");

    // Lost in part: the loss is booked.
    await page.getByRole("button", { name: "Record the outcome" }).click();
    const outcome = page.getByRole("dialog");
    await outcome.getByText("Lost", { exact: true }).click();
    await outcome.getByLabel("Taken back").fill(takaText(intent.amountPaisa + 1));
    await outcome.getByLabel("What the acquirer said").fill("Upheld in part");
    await outcome.getByRole("button", { name: "Record outcome" }).click();
    await expect(outcome.getByText("At most the disputed")).toBeVisible();
    await outcome.getByLabel("Taken back").fill(takaText(LOST_PAISA));
    await outcome.getByRole("button", { name: "Record outcome" }).click();
    await noDialog(page);
    await expect(page.getByText("Dispute lost. The loss is booked.")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await page.getByRole("tab", { name: "Details" }).click();
    await expect(page.getByRole("link", { name: "Open the loss entry" })).toBeVisible();

    // The list finds it among lost disputes.
    await page.goto(`/payments/online/disputes?status=lost&q=${caseReference}`);
    await expect(page.getByRole("heading", { name: "Payment disputes" })).toBeVisible();
    await expect(page.getByText(caseReference).first()).toBeVisible({ timeout: ROUND_TRIP_MS });

    // The payment's own page lists it under Disputes.
    await page.goto(`/payments/online/intents/${intent.id}`);
    await page.getByRole("tab", { name: "Disputes" }).click({ timeout: FIRST_LOAD_MS });
    const ofPayment = page.getByRole("list", { name: "Disputes" });
    await expect(ofPayment.getByRole("link")).toHaveCount(1, { timeout: ROUND_TRIP_MS });
    await expect(ofPayment).toContainText(caseReference);
    await expect(ofPayment).toContainText("Lost");

    // The acquirer's file: the payment, and the chargeback debit for what was lost.
    const csv = [
      "Transaction ID,Amount,Fee,Type",
      `${intent.transactionId},${takaText(intent.amountPaisa)},0.00,Payment`,
      `${caseReference},${takaText(LOST_PAISA)},0.00,Chargeback`,
    ].join("\n");
    await page.goto("/payments/online/settlements");
    await page.getByRole("button", { name: "Import a settlement file" }).click({
      timeout: FIRST_LOAD_MS,
    });
    const upload = page.getByRole("dialog");
    await upload.getByRole("button", { name: "Import" }).click();
    await expect(upload.getByText("Choose the settlement file")).toBeVisible();
    await upload.getByLabel("Settlement file").setInputFiles({
      name: "acquirer.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await upload.locator("#si-provider").click();
    await page.getByRole("option", { name: "bKash" }).click();
    await upload.getByLabel("Settlement reference").fill(`E2E-FILE-${caseReference}`);
    await upload.locator("#si-bank").click();
    await page.getByRole("option").first().click();
    await upload.getByRole("button", { name: "Import" }).click();
    await noDialog(page);
    await expect(page.getByRole("heading", { name: `E2E-FILE-${caseReference}` })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    const lines = page.getByRole("table", { name: "Settlement lines" });
    await expect(lines.getByText("Dispute debit matched")).toBeVisible();
    await lines.getByRole("link", { name: "Open the dispute" }).click();
    await expect(page.getByRole("heading", { name: caseReference })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });

    // Each outlet's Bangla QR set-up.
    await page.goto("/payments/online/bangla-qr");
    await expect(page.getByRole("heading", { name: "Bangla QR outlets" })).toBeVisible();
    await expect(page.getByText("Central settlement account")).toBeVisible();
  } finally {
    await api.put("/settings/payments.onlineGateways", { value: [], branchId });
  }
});
