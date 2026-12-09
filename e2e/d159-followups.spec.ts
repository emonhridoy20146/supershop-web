import { expect, test } from "@playwright/test";
import {
  apiOf,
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
  // Invoice numbers are branch-counter-year-sequence, e.g. on the e2e counter:
  // https://regex101.com/?regex=Sale%20%5BA-Z0-9%5D%2B-%5BA-Z0-9%5D%2B-%5Cd%7B4%7D-%5Cd%7B6%7D%20complete&testString=Sale%20MN-E2EW-2627-000045%20complete
  // "Sale MN-E2EW-2627-000045 complete" matches; "Sale complete" does not.
  await expect(page.getByText(/Sale [A-Z0-9]+-[A-Z0-9]+-\d{4}-\d{6} complete/)).toBeVisible();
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

test("a lease with rising rent is renewed, then ended early", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const me = await owner.get<{ branches: { id: string; code: string; name: string }[] }>(
    "/auth/me",
  );
  const branch = me.branches[0];
  if (!branch) throw new Error("No branch");
  const stamp = Date.now().toString(36).toUpperCase();
  const landlord = await owner.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E Landlord ${stamp}`,
    tin: Date.now().toString().slice(-12).padStart(12, "1"),
  });

  // Q-FIN13: rent in advance, rising 10 % after a year; the preview uses the shared schedule.
  await page.goto("/accounting/leases/new");
  await page.locator("#lease-code").fill(`LR${stamp.slice(-6)}`);
  await page.getByRole("combobox", { name: /^Branch/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await page.locator("#lease-description").fill("Store room behind the shop");
  await page.locator("#lease-landlord").click();
  await page.getByPlaceholder("Search…").fill(landlord.name);
  await page.getByRole("option", { name: new RegExp(landlord.name) }).click();
  await page.locator("#lease-term").fill("24");
  await page.locator("#lease-rent").fill("10000");
  await page.locator("#lease-rate").fill("12");
  await page.locator("#lease-timing").click();
  await page.getByRole("option", { name: /in advance/ }).click();
  await page.getByRole("switch", { name: "The rent rises during the term" }).click();
  await page.locator("#lease-every").fill("12");
  await page.locator("#lease-percent").fill("10");
  // 12 × ৳10,000 + 12 × ৳11,000 of rent over the term.
  await expect(page.getByRole("region", { name: "What the lease books" })).toContainText(
    "৳2,52,000.00",
  );
  await page.getByRole("button", { name: "Save lease" }).click();
  await expect(page).toHaveURL(/\/accounting\/leases\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText(/in advance, rising 10% every 12 months/)).toBeVisible();

  // Renewed for a year: the liability is re-measured.
  const action = async (name: string) => {
    const button = page.getByRole("button", { name, exact: true });
    if (await button.isVisible()) return button.click();
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name }).click();
  };
  await action("Renew or extend");
  const renew = page.getByRole("dialog");
  await renew.locator("#renew-months").fill("12");
  await renew.locator("#renew-reason").fill("Landlord agreed one more year");
  await renew.getByRole("button", { name: "Renew" }).click();
  await expect(renew).toBeHidden();
  await page.getByRole("tab", { name: /^Changes/ }).click();
  await expect(page.getByRole("list", { name: "Changes" })).toContainText("Renewed from");

  // Ended early with ৳5,000 paid to the landlord.
  await action("End early");
  const end = page.getByRole("dialog");
  await end.locator("#terminate-penalty").fill("5000");
  await end.locator("#terminate-reason").fill("Moving to a bigger store");
  await end.getByRole("button", { name: "End the lease" }).click();
  await expect(end).toBeHidden();
  await expect(page.getByText("Ended early").first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Changes" })).toContainText("Paid to end early");
});

test("a transfer to another legal entity is sold with a Mushak-6.3 and paid", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page, { qtyMilli: 5000 });
  if (!branchId) throw new Error("The owner has no branch");
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const digits = Date.now().toString();
  // Q-ORG13: a second company with its own outlet and bank.
  const entity = await owner.post<{ id: string; code: string; name: string }>("/legal-entities", {
    id: uuidv7(),
    code: `IC${stamp.slice(-5)}`,
    name: `E2E Sister Co ${stamp}`,
    vatRegistered: true,
    bin: digits.slice(-9),
    tin: digits.slice(-12).padStart(12, "2"),
  });
  const buyerBranch = {
    id: uuidv7(),
    code: `Y${stamp.slice(-3)}`,
    name: `E2E sister shop ${stamp}`,
  };
  await owner.post("/branches", { ...buyerBranch, legalEntityId: entity.id });
  await apiOf(page, () => buyerBranch.id).post("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E sister bank ${stamp}`,
    branchId: buyerBranch.id,
    bankName: "Sonali Bank",
    accountNo: `55${digits.slice(-10)}`,
    openingBalancePaisa: 10_000_000,
  });
  await api.post("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `E2E seller bank ${stamp}`,
    branchId,
    bankName: "Sonali Bank",
    accountNo: `56${digits.slice(-10)}`,
    openingBalancePaisa: 0,
  });

  const transfer = await api.post<{ id: string; number: string }>("/transfers", {
    id: uuidv7(),
    fromBranchId: branchId,
    toBranchId: buyerBranch.id,
    notes: "E2E inter-company",
    lines: [{ variantId, qtyMilli: 2000 }],
  });
  await page.goto(`/inventory/transfers/${transfer.id}`);
  await expect(page.getByText("Inter-company sale").first()).toBeVisible();
  await page.getByRole("button", { name: "Dispatch", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(entity.name);
  // ৳50 a piece excluding VAT, above the ৳40 cost.
  await dialog.getByLabel(new RegExp(`^Price of .* excluding VAT`)).fill("50");
  await dialog.getByRole("button", { name: "Dispatch" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Mushak-6.3").first()).toBeVisible();
  await expect(page.getByText("Mushak-6.5")).toHaveCount(0);

  await page.getByRole("tab", { name: "Inter-company sale" }).click();
  const sale = page.getByRole("tabpanel");
  await expect(sale).toContainText(name);
  await expect(sale).toContainText("৳100.00");
  const action = async (label: string) => {
    const button = page.getByRole("button", { name: label, exact: true });
    if (await button.isVisible()) return button.click();
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: label }).click();
  };
  await action("Record a payment");
  const pay = page.getByRole("dialog");
  await pay.locator("#settle-from").click();
  await page.getByRole("option", { name: new RegExp(`E2E sister bank ${stamp}`) }).click();
  await pay.locator("#settle-to").click();
  await page.getByRole("option", { name: new RegExp(`E2E seller bank ${stamp}`) }).click();
  await pay.locator("#settle-reference").fill(`NPSB-${stamp}`);
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(pay).toBeHidden();
  await expect(page.getByRole("list", { name: "Payments" })).toContainText(`NPSB-${stamp}`);
  await expect(page.getByText("Still owed").first()).toBeVisible();
  const after = await api.get<{ intercompany: { outstandingPaisa: number } }>(
    `/transfers/${transfer.id}`,
  );
  expect(after.intercompany.outstandingPaisa).toBe(0);
});

test("the owner sets a role's discount limits; system roles show their defaults", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const roles = await owner.get<{ id: string; key: string }[]>("/roles?pageSize=100");
  const cashier = roles.find((role) => role.key === "cashier");
  if (!cashier) throw new Error("No cashier role");
  // Q-PR4: the seeded cashier limits, with the default shown.
  await page.goto(`/settings/roles/${cashier.id}`);
  await page.getByRole("tab", { name: "Discount limits" }).click();
  await expect(page.getByText(/Default for this role: 5% a line/)).toBeVisible();

  // A custom role (a copy of nothing) gets 7.5 % a line up to ৳300 and 3 % a bill.
  const role = await owner.post<{ id: string }>("/roles", {
    id: uuidv7(),
    name: `E2E senior cashier ${Date.now().toString(36)}`,
    permissions: ["dashboard.view"],
  });
  await page.goto(`/settings/roles/${role.id}`);
  await page.getByRole("tab", { name: "Discount limits" }).click();
  await page.locator("#limit-line").fill("7.5");
  await page.locator("#limit-line-cap").fill("300");
  await page.locator("#limit-bill").fill("3");
  await page.getByRole("button", { name: "Save limits" }).click();
  await expect(page.getByText("Discount limits saved")).toBeVisible();
  await expect(page.getByText("7.5% a line (up to ৳300.00), 3% a bill").first()).toBeVisible();
  const saved = await owner.get<{ discountLimits: { maxLineDiscountBp: number } }>(
    `/roles/${role.id}`,
  );
  expect(saved.discountLimits.maxLineDiscountBp).toBe(750);
  await owner.post(`/roles/${role.id}/archive`, {}).catch(() => undefined);
});
