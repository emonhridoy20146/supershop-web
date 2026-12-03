import { expect, test } from "@playwright/test";
import {
  openCounter,
  password,
  productWithStock,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";

/**
 * Owner-delegated follow-ups (D-159, D-160) on the web:
 * - Q-PR6: bKash money refunded back by bKash instead of the branch's usual way needs a manager's
 *   PIN; the return then shows where the money went.
 * - Q-SER1: dispatching a transfer of a serial-tracked product asks for the serial of each piece.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");
test.beforeAll(requirePassword);

test("refunding a bKash payment another way needs a manager's PIN", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const { api, barcode, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  // The branch refunds electronic payments in cash; the test owner approves with their own PIN.
  await api.put("/settings/sales.electronicRefundMethod", { value: "cash", branchId });
  const pin = "730541";
  await api.post("/auth/pin", { currentPassword: password, pin });
  const me = await api.get<{ user: { name: string } }>("/auth/me");

  const scan = await openCounter(page);
  await scan.fill(barcode);
  await scan.press("Enter");
  await expect(page.getByRole("button", { name: /^Pay/ })).toBeEnabled();
  await page.keyboard.press("F12");
  await page.getByRole("radio", { name: /bKash/ }).click();
  await page.getByRole("button", { name: /^Fill/ }).click();
  await page.locator("#pos-pay-reference").fill(`D159${Date.now() % 100_000}`);
  await page.getByRole("button", { name: "Add payment" }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(/Sale B\w+-\d+-\d{4}-\d{6} complete/)).toBeVisible();
  const [sale] = await api.get<{ id: string; invoiceNo: string }[]>(
    "/sales?pageSize=1&sort=-soldAt",
  );
  if (!sale) throw new Error("The sale is not listed");

  await page.goto(`/sales/${sale.id}/return`);
  await page.getByRole("button", { name: "Everything left" }).click();
  await page.locator("#return-reason").fill("Wrong item");
  await page.locator("#return-refund-to").click();
  await page.getByRole("option", { name: /Back by the same method/ }).click();
  await page.getByRole("button", { name: "Take back and refund" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Refund another way" })).toBeVisible();
  await expect(dialog).toContainText("cash");
  await dialog.getByRole("combobox", { name: "Approved by" }).click();
  await page.getByRole("option", { name: me.user.name, exact: true }).click();
  await dialog.getByLabel("Manager PIN").fill(pin);
  await dialog.getByLabel("Reason").fill("Customer asked for the money back on bKash");
  await dialog.getByRole("button", { name: "Approve the return" }).click();
  await expect(page).toHaveURL(/\/sales\/returns\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await page.getByRole("tab", { name: "Refund" }).click();
  await expect(page.getByText("Sent back by the same method for bKash")).toBeVisible();
});

test("a serial-tracked transfer asks for each piece's serial", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page, { qtyMilli: 1000 });
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{ branches: { id: string; type?: string }[] }>("/auth/me");
  const to = me.branches.find((branch) => branch.id !== branchId);
  if (!to) throw new Error("The owner needs a second branch");

  // A phone tracked by IMEI: two received with their serials.
  const stamp = Date.now().toString(36).toUpperCase();
  const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  const [supplier] = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const pc = units.find((unit) => unit.code === "pc");
  if (!category || !supplier || !pc) throw new Error("Seed data is missing");
  const phone = `E2E phone ${stamp}`;
  const phoneId = uuidv7();
  await api.post("/products", {
    id: uuidv7(),
    name: phone,
    categoryId: category.id,
    baseUnitId: pc.id,
    saleType: "piece",
    vatRateBp: 0,
    trackSerial: true,
    variants: [
      { id: phoneId, name: phone, pricePaisa: 1_500_000, mrpPaisa: null, isDefault: true },
    ],
  });
  const receipt = await api.post<{ id: string; lines: { id: string }[] }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier.id,
    lines: [{ variantId: phoneId, qtyMilli: 2000, costPaisa: 1_200_000 }],
  });
  const serials = [`IMEI${stamp}A`, `IMEI${stamp}B`];
  await api.post(`/goods-receipts/${receipt.id}/post`, {
    acknowledgeWarnings: true,
    serials: [{ itemId: receipt.lines[0]?.id, serialNos: serials }],
  });

  const transfer = await api.post<{ id: string; number: string }>("/transfers", {
    id: uuidv7(),
    fromBranchId: branchId,
    toBranchId: to.id,
    notes: "E2E serials",
    lines: [
      { variantId: phoneId, qtyMilli: 1000 },
      { variantId, qtyMilli: 1000 },
    ],
  });
  await page.goto(`/inventory/transfers/${transfer.id}`);
  await page.getByRole("button", { name: "Dispatch", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Dispatch" }).click();
  // The phone needs its serial; the soap does not.
  await expect(dialog.getByText("Scan the serial of each piece sent")).toBeVisible();
  const field = dialog.getByLabel(new RegExp(`^Serials: ${phone}`));
  await expect(field).toBeVisible();
  await expect(dialog.getByLabel(new RegExp(`^Serials: ${name}`))).toHaveCount(0);
  await field.fill(serials[0] ?? "");
  await dialog.getByRole("button", { name: "Dispatch" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("In transit", { exact: true }).first()).toBeVisible();

  const serial = await api.get<{ status: string }[]>(
    `/serials?q=${encodeURIComponent(serials[0] ?? "")}&pageSize=1`,
  );
  expect(serial[0]?.status).toBe("in_transit");
});
