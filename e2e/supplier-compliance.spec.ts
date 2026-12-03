import { expect, test, type Page } from "@playwright/test";
import { apiOf, portalSignIn, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E7 part 2 on the D-152 API (SUP-09, SUP-10, SUP-14): a supplier answers two claims in
 * the portal (accepts one for less, rejects the other) and then sees the accepted one deducted,
 * by category, next to goods returned; it downloads the TDS certificate for a payment; and it
 * asks to update its TIN and trade licence with the renewed certificate attached, which the shop
 * approves from the back office so the supplier's record and its compliance tab follow.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

async function portalFirstSignIn(portal: Page, phone: string, temporary: string) {
  await portal.goto("/supplier/login");
  await portalSignIn(portal, phone, temporary);
  await expect(portal).toHaveURL(/\/supplier\/change-password/, { timeout: 60_000 });
  const chosen = `Ledger-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal).not.toHaveURL(/change-password/, { timeout: 60_000 });
}

const today = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

test("claims answered and deducted; TDS certificate; compliance update approved", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(360_000);
  await signIn(page);
  const stamp = Date.now().toString(36).toUpperCase();
  const supplier = await apiOf(page, () => null).post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E Claims Supplier ${stamp}`,
  });
  // A posted receipt of 20 soaps at ৳40; one is sent back (৳40 of goods returned).
  const { receiptId, variantId, branchId } = await productWithStock(page, {
    supplierId: supplier.id,
  });
  const api = apiOf(page, () => branchId);
  const purchaseReturn = await api.post<{ id: string }>("/purchase-returns", {
    id: uuidv7(),
    supplierId: supplier.id,
    goodsReceiptId: receiptId,
    reason: "damaged",
    lines: [{ variantId, qtyMilli: 1_000 }],
  });
  await api.post(`/purchase-returns/${purchaseReturn.id}/post`, {});
  const crushed = await api.post<{ id: string; number: string }>("/supplier-claims", {
    id: uuidv7(),
    supplierId: supplier.id,
    type: "damage",
    refType: "goods_receipt",
    refId: receiptId,
    amountPaisa: 30_000,
    description: `Five cartons crushed ${stamp}`,
  });
  const short = await api.post<{ id: string; number: string }>("/supplier-claims", {
    id: uuidv7(),
    supplierId: supplier.id,
    type: "short_supply",
    amountPaisa: 10_000,
    description: `Two pieces short ${stamp}`,
  });

  // SUP-10: a ৳1,000 payment with 5% TDS withheld for this supplier only. Withholding is a
  // global switch, put back as it was afterwards; the rule is closed again.
  const settings = await api.get<{ key: string; value: unknown }[]>("/settings");
  const before = settings.find((setting) => setting.key === "purchasing.withholdingEnabled");
  await api.put("/settings/purchasing.withholdingEnabled", { value: true });
  const rule = await api.post<{ id: string }>("/withholding-rules", {
    id: uuidv7(),
    type: "tds",
    name: `E2E TDS ${stamp}`,
    rateBp: 500,
    appliesTo: { scope: "suppliers", supplierIds: [supplier.id], service: "Supply of goods" },
    validFrom: today(),
  });
  try {
    const accounts =
      await api.get<{ id: string; type: string; branch: { id: string } | null }[]>(
        "/cash-accounts",
      );
    const safe = accounts.find((row) => row.type === "safe" && row.branch?.id === branchId);
    if (!safe) throw new Error("The branch has no safe");
    await api.post("/supplier-payments", {
      id: uuidv7(),
      supplierId: supplier.id,
      method: "cash",
      cashAccountId: safe.id,
      amountPaisa: 100_000,
      withholdingRuleIds: [rule.id],
    });
  } finally {
    await api.patch(`/withholding-rules/${rule.id}`, { isActive: false });
    await api.put("/settings/purchasing.withholdingEnabled", { value: before?.value ?? false });
  }

  const phone = `01744${Date.now().toString().slice(-6)}`;
  const portalUser = await api.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: `E2E Accounts ${stamp}`, phone },
  );
  if (!portalUser.temporaryPassword) throw new Error("No temporary password was made");
  const portal = await (await browser.newContext()).newPage();
  await portalFirstSignIn(portal, phone, portalUser.temporaryPassword);

  // SUP-09: accept the damage claim for ৳200 of the ৳300, reject the short-supply one.
  await portal.goto("/supplier/deductions");
  const claims = portal.getByRole("list", { name: "Claims" });
  const crushedCard = claims.getByRole("listitem").filter({ hasText: crushed.number });
  await expect(crushedCard).toContainText("Waiting for your answer");
  await expect(crushedCard).toContainText("৳300.00");
  await crushedCard.getByRole("button", { name: "Accept" }).click();
  const accept = portal.getByRole("dialog");
  await accept.getByLabel("You accept").fill("400");
  await accept.getByRole("button", { name: "Accept" }).click();
  await expect(accept.getByText("You cannot accept more than was claimed")).toBeVisible();
  await accept.getByLabel("You accept").fill("200");
  await accept.getByLabel("Note").fill("Two cartons were already damaged on arrival");
  await accept.getByRole("button", { name: "Accept" }).click();
  await expect(portal.getByText(`Claim ${crushed.number} accepted`)).toBeVisible();
  await expect(crushedCard).toContainText("You accepted ৳200.00 of it.");
  const shortCard = claims.getByRole("listitem").filter({ hasText: short.number });
  await shortCard.getByRole("button", { name: "Reject" }).click();
  const reject = portal.getByRole("dialog");
  await reject.getByRole("textbox").fill("Delivered in full; signed delivery note");
  await reject.getByRole("button", { name: "Reject" }).click();
  await expect(portal.getByText(`Claim ${short.number} rejected`)).toBeVisible();
  await expect(shortCard).toContainText("Rejected");

  // The shop settles the accepted ৳200 with a debit note; it shows as a return claim.
  await api.post(`/supplier-claims/${crushed.id}/settle`, { debitNoteId: uuidv7() });
  await portal.reload();
  const byCategory = portal.getByRole("list", { name: "By category" });
  const category = (name: string) => byCategory.getByRole("listitem").filter({ hasText: name });
  await expect(category("Return claims")).toContainText("৳200.00");
  await expect(category("Goods returned")).toContainText("৳40.00");
  await expect(category("Deducted in all")).toContainText("৳240.00");
  await expect(crushedCard).toContainText("Deducted");

  // SUP-10: the TDS certificate, 5% of ৳1,000.
  await portal.goto("/supplier/certificates");
  const certificate = portal.getByRole("row").filter({ hasText: "TDS" });
  await expect(certificate).toContainText("৳1,000.00");
  await expect(certificate).toContainText("5%");
  await expect(certificate).toContainText("৳50.00");
  const pdf = portal.waitForEvent("download");
  await certificate.getByRole("button", { name: /as PDF$/ }).click();
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);

  // SUP-14: the TIN is missing; the supplier sends it with a renewed trade licence.
  await portal.goto("/supplier/compliance");
  const items = portal.getByRole("list", { name: "Registrations and licences" });
  await expect(
    items.getByRole("listitem").filter({ hasText: "Tax identification (TIN)" }),
  ).toContainText("Not on record");
  await portal.getByRole("button", { name: "Update your details" }).click();
  await portal.getByRole("button", { name: "Send for checking" }).click();
  await expect(portal.getByText("Change at least one item")).toBeVisible();
  const tin = `${Date.now()}`.slice(-12).padStart(12, "4");
  await portal.getByLabel("e-TIN").fill("12");
  await portal.getByRole("button", { name: "Send for checking" }).click();
  await expect(portal.locator("#compliance-tin-error")).toBeVisible();
  await portal.getByLabel("e-TIN").fill(tin);
  await portal.getByLabel("Trade licence number").fill(`TL-${stamp}`);
  await portal.getByLabel("Trade licence expires").fill("2027-06-30");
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
  await upload.getByLabel("Title").fill(`Trade licence ${stamp}`);
  await upload.getByLabel("Expires on").fill("2027-06-30");
  await upload.getByRole("button", { name: "Add document" }).click();
  await expect(upload).toHaveCount(0);
  await expect(portal.getByLabel(new RegExp(`Trade licence ${stamp}`))).toBeChecked();
  await portal.getByRole("button", { name: "Send for checking" }).click();
  await expect(portal.getByText("Update sent to the shop")).toBeVisible();
  await expect(portal.getByText("Your update is waiting for the shop")).toBeVisible();
  await expect(portal.getByRole("button", { name: "Update your details" })).toBeDisabled();

  // The shop sees it on the supplier and approves it against the certificate.
  await page.goto(`/suppliers/${supplier.id}`);
  await page.getByRole("tab", { name: "Compliance" }).click();
  await page.getByRole("link", { name: "Check the update" }).click();
  await expect(page.getByRole("heading", { name: `Update from ${supplier.name}` })).toBeVisible();
  const changes = page.getByRole("table", { name: "Requested changes" });
  await expect(changes.getByRole("row").filter({ hasText: "e-TIN" })).toContainText(tin);
  await expect(changes.getByRole("row").filter({ hasText: "Trade licence expires" })).toContainText(
    "30 Jun 2027",
  );
  await expect(page.getByRole("list", { name: "Attached certificates" })).toContainText(
    `Trade licence ${stamp}`,
  );
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Update approved")).toBeVisible();

  await page.goto(`/suppliers/${supplier.id}`);
  await expect(page.locator("#supplier-tin")).toHaveValue(tin);
  await expect(page.locator("#supplier-licence-expiry")).toHaveValue("2027-06-30");
  await portal.reload();
  await expect(
    items.getByRole("listitem").filter({ hasText: "Tax identification (TIN)" }),
  ).toContainText(tin);
  await expect(portal.getByRole("row").filter({ hasText: "e-TIN" }).first()).toContainText(
    "Approved",
  );
});
