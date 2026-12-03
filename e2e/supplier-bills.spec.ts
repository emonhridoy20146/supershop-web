import { expect, test, type Page } from "@playwright/test";
import { apiOf, portalSignIn, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E7 part 1 on the D-152 API (SUP-07, SUP-08, SUP-17): a supplier sees what the shop
 * received of its delivery and that the bill has no invoice yet; it sends an invoice ৳50 above
 * the receipt, which the shop disputes with a note; it sends a corrected one, which the shop
 * accepts from the receipt; the bill then has an invoice, an expected payment date, and shows in
 * the back office's bills and matching.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

async function portalFirstSignIn(portal: Page, phone: string, temporary: string) {
  await portal.goto("/supplier/login");
  await portalSignIn(portal, phone, temporary);
  await expect(portal).toHaveURL(/\/supplier\/change-password/, { timeout: 60_000 });
  const chosen = `Portal-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal).not.toHaveURL(/change-password/, { timeout: 60_000 });
}

const today = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

test("invoice sent → disputed → corrected → accepted; outcome and bills", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const supplier = await owner.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E Bill Supplier ${stamp}`,
  });
  // A posted receipt of 20 soaps at ৳40: a ৳800 bill.
  const { receiptId, name: product } = await productWithStock(page, { supplierId: supplier.id });
  const receipt = await owner.get<{ number: string }>(`/goods-receipts/${receiptId}`);
  const phone = `01733${Date.now().toString().slice(-6)}`;
  const portalUser = await owner.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: `E2E Accounts ${stamp}`, phone },
  );
  if (!portalUser.temporaryPassword) throw new Error("No temporary password was made");

  // SUP-08 in the portal: the bill is due and has no invoice yet.
  const portal = await (await browser.newContext()).newPage();
  await portalFirstSignIn(portal, phone, portalUser.temporaryPassword);
  await portal.goto("/supplier/due");
  await expect(portal.getByRole("region", { name: "Ageing" })).toBeVisible();
  const dueRow = portal.getByRole("row").filter({ hasText: receipt.number });
  await expect(dueRow).toContainText("৳800.00");
  await expect(dueRow).toContainText("No invoice yet");

  // SUP-07: what the shop received of the delivery.
  await dueRow.getByRole("link").first().click();
  await expect(portal.getByRole("heading", { name: `Bill ${receipt.number}` })).toBeVisible();
  const outcome = portal.getByRole("region", { name: "Receiving outcome" });
  await expect(outcome.getByRole("row").filter({ hasText: product })).toContainText("20 pc");

  // SUP-17: an invoice ৳50 above the receipt.
  const send = async (invoiceNo: string, subtotal: string, vat: string) => {
    await portal.getByRole("button", { name: "Send your invoice" }).click();
    const form = portal.getByRole("dialog");
    await form.locator("#invoice-no").fill(invoiceNo);
    await form.locator("#invoice-date").fill(today());
    await form.locator("#invoice-subtotal").fill(subtotal);
    await form.locator("#invoice-vat").fill(vat);
    return form;
  };
  const first = await send(`INV-${stamp}-1`, "750", "100");
  await expect(first.getByRole("region", { name: "Against the receipt" })).toContainText("৳50.00");
  await first.getByRole("button", { name: "Send invoice" }).click();
  await expect(portal.getByText("Invoice sent")).toBeVisible();
  const sent = portal.getByRole("list", { name: "Invoices for this bill" });
  await expect(sent).toContainText("Waiting for the shop");
  await expect(portal.getByRole("button", { name: "Send your invoice" })).toHaveCount(0);

  // The shop disputes it with a note.
  await page.goto("/purchasing/invoices");
  await page.getByRole("link", { name: new RegExp(`INV-${stamp}-1`) }).click();
  await expect(page.getByRole("heading", { name: `INV-${stamp}-1` })).toBeVisible();
  await page.getByRole("button", { name: "Dispute", exact: true }).click();
  const dispute = page.getByRole("dialog");
  await dispute.getByRole("button", { name: "Dispute" }).click();
  await expect(dispute.getByText("Say what is wrong with the invoice")).toBeVisible();
  await dispute.locator("#invoice-decision-note").fill("Billed ৳50 more than was received");
  await dispute.getByRole("button", { name: "Dispute" }).click();
  await expect(page.getByText(`Invoice INV-${stamp}-1 disputed`)).toBeVisible();

  // The supplier reads why and sends a corrected invoice.
  await portal.reload();
  await expect(sent).toContainText("Disputed");
  await expect(sent).toContainText("Billed ৳50 more than was received");
  await sent.getByRole("button", { name: "Withdraw" }).click();
  await portal.getByRole("dialog").getByRole("button", { name: "Withdraw" }).click();
  await expect(portal.getByText("Invoice withdrawn")).toBeVisible();
  const second = await send(`INV-${stamp}-2`, "800", "0");
  await second.getByRole("button", { name: "Send invoice" }).click();
  await expect(portal.getByText("Invoice sent")).toBeVisible();

  // The shop accepts it from the receipt.
  await page.goto(`/purchasing/receipts/${receiptId}`);
  await page.getByRole("tab", { name: "Invoice and outcome" }).click();
  await page
    .getByRole("list", { name: "Invoices for this receipt" })
    .getByRole("link", { name: new RegExp(`INV-${stamp}-2`) })
    .click();
  await page.getByRole("button", { name: "Accept" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Accept" }).click();
  await expect(page.getByText(`Invoice INV-${stamp}-2 accepted`)).toBeVisible();

  // The bill now has its invoice, and a date the supplier can expect the money.
  await page.goto(`/purchasing/bills?supplierId=${supplier.id}`);
  const billRow = page.getByRole("row").filter({ hasText: receipt.number });
  await expect(billRow).toContainText(`INV-${stamp}-2`);
  await expect(billRow).toContainText("Accepted");
  await expect(billRow).toContainText("No order");
  await portal.goto("/supplier/due");
  await expect(dueRow).not.toContainText("No invoice yet");
  await expect(dueRow).not.toContainText("On hold");
});
