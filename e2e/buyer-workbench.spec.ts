import { expect, test } from "@playwright/test";
import { apiOf, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * PUR-14 (D-193): the buyer workbench proposes orders from stock, sales and safety stock; lines
 * without an exception go through, flagged lines wait for the buyer, then the proposal becomes
 * draft purchase orders, one per supplier.
 */

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const TEST_MS = 240_000;
const HELD_MILLI = 1000;
const MINIMUM_MILLI = 5000;
const MAXIMUM_MILLI = 10_000;
const LEAD_DAYS = 2;

interface ProposalDto {
  status: string;
  lines: { variant: { id: string }; decision: string; purchaseOrder: { id: string } | null }[];
}

test.beforeEach(() => requirePassword());

test("a flagged line is decided and the proposal becomes a purchase order", async ({ page }) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const stamp = Date.now();
  const supplierName = `E2E workbench supplier ${stamp}`;
  const supplier = await apiOf(page, () => null).post<{ id: string }>("/suppliers", {
    id: uuidv7(),
    name: supplierName,
  });
  const { api, variantId, branchId, name } = await productWithStock(page, {
    qtyMilli: HELD_MILLI,
    supplierId: supplier.id,
  });
  if (!branchId) throw new Error("No branch");
  await api.put(`/suppliers/${supplier.id}/products/${variantId}`, {
    supplierSku: null,
    packId: null,
    minOrderMilli: null,
    leadTimeDays: LEAD_DAYS,
    isPreferred: true,
  });
  await api.put(`/variants/${variantId}/branches/${branchId}`, {
    isListed: true,
    minQtyMilli: MINIMUM_MILLI,
    maxQtyMilli: MAXIMUM_MILLI,
    reorderQtyMilli: null,
  });

  await page.goto("/purchasing/proposals");
  await expect(page.getByRole("heading", { name: "Buyer workbench" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Propose orders" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Propose orders" });
  await dialog.locator("#proposal-supplier").click();
  await page.keyboard.type(supplierName);
  await page.getByRole("option", { name: supplierName }).click();
  await dialog.getByRole("button", { name: "Propose", exact: true }).click();
  await expect(page).toHaveURL(/\/purchasing\/proposals\/[0-9a-f-]+$/, { timeout: ROUND_TRIP_MS });

  // Never sold: ordered to the minimum, flagged, and the proposal waits for the buyer.
  const line = page.getByRole("listitem").filter({ hasText: name });
  await expect(line.getByText("No sales history", { exact: false })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(line.getByText("Needs a decision")).toBeVisible();
  await expect(page.getByRole("button", { name: "Make purchase orders" })).toBeDisabled();
  await expect(page.getByText("1 flagged line still needs a decision")).toBeVisible();

  await line.getByRole("button", { name: "Decide" }).click();
  const decision = page.getByRole("dialog", { name });
  await decision.locator("#decision-qty").fill("6");
  await decision.locator("#decision-note").fill("E2E: launch stock");
  await decision.getByRole("button", { name: "Order this" }).click();
  await expect(decision).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(line.getByText("Accepted", { exact: true })).toBeVisible();
  await expect(line.getByText("(proposed", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Make purchase orders" }).click();
  await page
    .getByRole("dialog", { name: "Make purchase orders?" })
    .getByRole("button", { name: "Make purchase orders" })
    .click();
  await expect(page).toHaveURL(/\/purchasing\/orders$/, { timeout: ROUND_TRIP_MS });

  const [proposal] = await api.get<{ id: string }[]>(
    `/order-proposals?status=converted&sort=-createdAt&pageSize=1`,
  );
  if (!proposal) throw new Error("No converted proposal");
  const detail = await api.get<ProposalDto>(`/order-proposals/${proposal.id}`);
  const ordered = detail.lines.find((entry) => entry.variant.id === variantId);
  expect(ordered?.decision).toBe("accepted");
  expect(ordered?.purchaseOrder).not.toBeNull();
});
