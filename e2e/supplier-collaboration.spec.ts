import { expect, test } from "@playwright/test";
import { apiOf, productWithStock, purchaser, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.20 on API 6.8 (SRM-07, 08, 10): a purchaser orders from a supplier and the owner
 * approves; in the portal the supplier proposes a new price, then confirms, sends a shipping
 * notice with a batch and uploads its trade licence; the shop sees the proposal on the order,
 * receives the notice into a draft goods receipt and finds the licence on the supplier's page.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

/** The smallest PDF a browser accepts as one, for the document upload. */
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

test("supplier answers, sends a notice and a document; the shop receives", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E portal supplier ${Date.now()}`,
  });

  // A purchaser drafts the order; the owner approves it (no one approves their own).
  const buyer = await purchaser(browser, page, branchId);
  const order = await apiOf(buyer, () => branchId).post<{ id: string; number: string | null }>(
    "/purchase-orders",
    {
      id: uuidv7(),
      supplierId: supplier.id,
      lines: [{ variantId, qtyMilli: 10_000, costPaisa: 4_000 }],
    },
  );
  const approved = await api.post<{ number: string }>(`/purchase-orders/${order.id}/approve`, {
    acknowledgeWarnings: true,
  });
  await buyer.context().close();

  // The supplier's portal user signs in and sets a password.
  const phone = `01766${String(Date.now()).slice(-6)}`;
  const created = await api.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: "E2E Dispatch Clerk", phone },
  );
  if (!created.temporaryPassword) throw new Error("No temporary password");
  const context = await browser.newContext();
  const portal = await context.newPage();
  await portal.goto(`/supplier/orders/${order.id}`);
  await portal.getByLabel("Phone number or e-mail").fill(phone);
  await portal.getByLabel("Password", { exact: true }).fill(created.temporaryPassword);
  await portal.getByRole("button", { name: "Sign in" }).click();
  await expect(portal).toHaveURL(/\/supplier\/change-password/, { timeout: 60_000 });
  const chosen = `Portal-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(created.temporaryPassword);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal.getByRole("heading", { name: `Order ${approved.number}` })).toBeVisible({
    timeout: 60_000,
  });

  // SRM-08: the supplier proposes ৳42 instead of ৳40.
  await expect(portal.getByText("Please answer this order")).toBeVisible();
  await portal.getByRole("button", { name: "Propose changes" }).click();
  const propose = portal.getByRole("dialog");
  await propose.getByLabel("Your price for line 1").fill("42");
  await propose.getByLabel("Why").fill("Mill price rose this week");
  await propose.getByRole("button", { name: "Send proposal" }).click();
  await expect(portal.getByText(/You answered: Changes proposed/)).toBeVisible();

  await page.goto(`/purchasing/orders/${order.id}`);
  const answer = page.getByRole("status").filter({ hasText: "Changes proposed by the supplier" });
  await expect(answer).toBeVisible({ timeout: 60_000 });
  await expect(answer).toContainText("Mill price rose this week");
  await expect(answer).toContainText("৳42.00");

  // The shop keeps its price; the supplier confirms after all and sends a notice.
  await portal.getByRole("button", { name: "Confirm order" }).click();
  await portal
    .getByRole("alertdialog")
    .or(portal.getByRole("dialog"))
    .getByRole("button", { name: "Confirm order" })
    .click();
  await expect(portal.getByText(/You answered: Confirmed/)).toBeVisible();
  await portal.getByRole("link", { name: "Send a shipping notice" }).click();
  await expect(portal.getByLabel("Quantity sent of line 1")).toHaveValue(/^10(\.000)?$/);
  await portal.getByLabel("Batch of line 1").fill("B-E2E");
  await portal.getByLabel("Vehicle number").fill("DHAKA-METRO-11");
  await portal.getByRole("button", { name: "Send notice" }).click();
  await expect(portal.getByRole("heading", { name: /^Shipping notice ASN-/ })).toBeVisible({
    timeout: 60_000,
  });
  await expect(portal.getByText("On the way")).toBeVisible();

  // SRM-10: the supplier uploads its trade licence, expiring in ten days.
  await portal.getByRole("link", { name: "Documents" }).click();
  await portal.getByRole("button", { name: "Add document" }).click();
  const upload = portal.getByRole("dialog");
  await upload.locator('input[type="file"]').setInputFiles({
    name: "trade-licence.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await expect(upload.getByText("File uploaded")).toBeVisible();
  await upload.getByRole("combobox", { name: "Kind" }).click();
  await portal.getByRole("option", { name: "Trade licence" }).click();
  await upload.getByLabel("Title").fill("Trade licence 2026");
  const soon = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await upload.getByLabel("Expires on").fill(soon);
  await upload.getByRole("button", { name: "Add document" }).click();
  await expect(portal.getByText("Trade licence 2026")).toBeVisible();
  await expect(portal.getByText("Expiring soon")).toBeVisible();

  // SRM-07: the shop receives the notice into a draft goods receipt.
  await page.goto("/purchasing/asns");
  await page.getByRole("link", { name: /^ASN-/ }).filter({ visible: true }).first().click();
  await expect(page.getByText("Batch B-E2E")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Receive" }).click();
  await page.getByRole("dialog").getByLabel("Supplier bill number").fill("INV-E2E-1");
  await page.getByRole("dialog").getByRole("button", { name: "Make draft receipt" }).click();
  await expect(page).toHaveURL(/\/purchasing\/receipts\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByText("Draft goods receipt").first()).toBeVisible();

  // The licence is on the supplier's page, marked as added by the supplier.
  await page.goto(`/suppliers/${supplier.id}?tab=documents`);
  await expect(page.getByText("Trade licence 2026")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/by the supplier/)).toBeVisible();
  await context.close();
});
