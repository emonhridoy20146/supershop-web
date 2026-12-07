import { expect, test } from "@playwright/test";
import type { PaymentIntentDto, SaleDto } from "@supershop/shared";
import { openCounter, productWithStock, requirePassword, signIn } from "./helpers";

/**
 * Task 7.8 web part, POS-25 (INT-02, D-170): with a Bangla QR merchant set up, the till shows a
 * QR of the bill amount. Paid through the acquirer, it lands on the bill by itself; the cashier
 * can also confirm one with the transaction id from the customer's app, or cancel one. The bill
 * keeps the transaction id and the QR it was paid by. The back office confirms a QR by hand.
 */
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");
test.beforeEach(requirePassword);

const MERCHANT = {
  tag: "26",
  guid: "bd.gov.bb.bangla-qr",
  merchantId: "MIDE2E0001",
  mcc: "5411",
  merchantName: "SuperShop",
  city: "Bogura",
  callback: false,
};
/**
 * The till's complete button with its shortcut: "Complete sale F12" matches, "Complete" does not.
 * https://regex101.com/?regex=Complete%20sale
 */
const COMPLETE_SALE = /Complete sale/;
/**
 * The till's banner: "Sale MN-W1-2627-000019 complete" matches, "Sale complete" does not.
 * https://regex101.com/?regex=Sale%20%5BA-Z0-9%5D%2B-%5BA-Z0-9%5D%2B-%5Cd%7B4%7D-%5Cd%7B6%7D%20complete
 */
const SALE_COMPLETE = /Sale [A-Z0-9]+-[A-Z0-9]+-\d{4}-\d{6} complete/;
/**
 * The invoice number in it: "MN-W1-2627-000019" matches, "MN-2627" does not.
 * https://regex101.com/?regex=%5BA-Z0-9%5D%2B-%5BA-Z0-9%5D%2B-%5Cd%7B4%7D-%5Cd%7B6%7D
 */
const INVOICE_NO = /[A-Z0-9]+-[A-Z0-9]+-\d{4}-\d{6}/;
/** The till asks every 2 s; the acquirer's word shows within a few asks. */
const POLL_WAIT_MS = 15_000;

test("take Bangla QR with a QR of the bill amount", async ({ page }) => {
  await signIn(page);
  const { api, barcode, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now());
  const waitingQr = async () => {
    const [latest] = await api.get<PaymentIntentDto[]>(
      "/online-payments/intents?provider=bangla_qr&status=pending&sort=-createdAt&pageSize=1",
    );
    if (!latest) throw new Error("No QR is waiting");
    return latest;
  };
  const sell = async () => {
    await scan.fill(barcode);
    await scan.press("Enter");
    await page.keyboard.press("F12");
    await page.getByRole("radio", { name: "Bangla QR" }).click();
  };
  const completed = async () => {
    await page.getByRole("button", { name: COMPLETE_SALE }).click();
    const done = page.getByText(SALE_COMPLETE);
    await expect(done).toBeVisible();
    const invoiceNo = INVOICE_NO.exec(await done.innerText())?.[0] ?? "";
    const [sale] = await api.get<SaleDto[]>(`/sales?q=${invoiceNo}&pageSize=1`);
    return api.get<SaleDto>(`/sales/${sale?.id ?? ""}`);
  };

  await api.put("/settings/payments.banglaQrMerchant", { value: MERCHANT, branchId });
  const scan = await openCounter(page);
  try {
    // 1. Paid through the acquirer: the till sees it and adds it with the transaction id. The
    // customer display shows the same QR while it waits.
    const opened = page.context().waitForEvent("page");
    await page.getByRole("button", { name: "Customer display" }).click();
    const display = await opened;
    await sell();
    await expect(page.getByLabel("Transaction ID")).toHaveCount(0);
    await page.getByRole("button", { name: "Show the QR" }).click();
    const panel = page.getByRole("region", { name: "Bangla QR payment" });
    await expect(panel.getByText("Waiting for the customer to pay")).toBeVisible();
    await expect(display.getByRole("img", { name: "Bangla QR QR code" })).toBeVisible();
    const first = await waitingQr();
    await expect(
      panel.getByRole("img", { name: `Bangla QR code for ${first.reference}` }),
    ).toBeVisible();
    await expect(panel.getByText("Waiting for the customer to pay")).toBeVisible();
    // The acquirer's word, as the webhook would record it.
    await api.post(`/online-payments/intents/${first.id}/confirm`, { transactionId: `AQ${stamp}` });
    const payments = page.getByRole("list", { name: "Payments" });
    await expect(payments.getByText(`AQ${stamp}`)).toBeVisible({ timeout: POLL_WAIT_MS });
    await expect(panel).toHaveCount(0);
    await expect(display.getByRole("img", { name: "Bangla QR QR code" })).toHaveCount(0);
    await display.close();
    const paidByAcquirer = await completed();
    expect(paidByAcquirer.payments).toEqual([
      expect.objectContaining({ method: "bangla_qr", reference: `AQ${stamp}` }),
    ]);
    expect(
      (await api.get<PaymentIntentDto>(`/online-payments/intents/${first.id}`)).appliedPaisa,
    ).toBe(first.amountPaisa);

    // 2. Confirmed at the counter with the id from the customer's app.
    await sell();
    await page.getByRole("button", { name: "Show the QR" }).click();
    await expect(panel.getByText("Waiting for the customer to pay")).toBeVisible();
    await panel.getByRole("button", { name: "The customer has paid" }).click();
    await panel.getByRole("button", { name: "Confirm payment" }).click();
    await expect(panel.getByText("Enter the transaction ID")).toBeVisible();
    await panel.getByLabel("Transaction ID from the customer's app").fill(`CT${stamp}`);
    await panel.getByRole("button", { name: "Confirm payment" }).click();
    await expect(payments.getByText(`CT${stamp}`)).toBeVisible();

    // Taken off the bill, a paid QR is kept aside and can be put back.
    await payments.getByRole("button", { name: "Remove Bangla QR payment" }).click();
    await expect(page.getByText("A paid Bangla QR of")).toBeVisible();
    await page.getByRole("button", { name: "Back to the bill" }).click();
    await expect(page.getByText("The customer has paid by Bangla QR.")).toBeVisible();
    await page.getByRole("button", { name: "Put it back" }).click();
    await expect(payments.getByText(`CT${stamp}`)).toBeVisible();
    const confirmedHere = await completed();
    expect(confirmedHere.payments).toEqual([
      expect.objectContaining({ method: "bangla_qr", reference: `CT${stamp}` }),
    ]);

    // 3. Cancelled: the QR can no longer be paid.
    await sell();
    await page.getByRole("button", { name: "Show the QR" }).click();
    await expect(panel.getByText("Waiting for the customer to pay")).toBeVisible();
    const third = await waitingQr();
    await panel.getByRole("button", { name: "Cancel the QR" }).click();
    await expect(panel).toHaveCount(0);
    expect((await api.get<PaymentIntentDto>(`/online-payments/intents/${third.id}`)).status).toBe(
      "cancelled",
    );

    // 4. A QR left waiting is confirmed by hand in the back office.
    await page.getByRole("button", { name: "Show the QR" }).click();
    await expect(panel.getByText("Waiting for the customer to pay")).toBeVisible();
    const fourth = await waitingQr();
    const office = await page.context().newPage();
    await office.goto(`/payments/online/intents/${fourth.id}`);
    await office.getByRole("button", { name: "Confirm payment" }).click();
    const dialog = office.getByRole("dialog");
    await dialog.getByLabel("Transaction ID").fill(`BO${stamp}`);
    await dialog.getByRole("button", { name: "Confirm payment" }).click();
    await expect(office.getByText("Paid", { exact: true }).first()).toBeVisible();
    await office.close();
    await expect(payments.getByText(`BO${stamp}`)).toBeVisible({ timeout: POLL_WAIT_MS });
    await completed();
  } finally {
    await api.put("/settings/payments.banglaQrMerchant", { value: null, branchId });
  }
});
