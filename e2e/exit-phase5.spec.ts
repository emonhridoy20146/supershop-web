import { readFileSync } from "node:fs";
import { devices, expect, test, type APIRequestContext } from "@playwright/test";
import {
  apiOf,
  openCounter,
  requirePassword,
  signIn,
  uuidv7,
  apiLogMark,
  smsCodeAfter,
} from "./helpers";

/**
 * Phase 5 exit check (docs/PROGRESS.md):
 *
 * 1. An order placed by a customer on a phone (the storefront at phone size, signed in by SMS
 *    code) is picked, becomes a sale with the correct stock and VAT (the product's own and the
 *    home delivery's, VAT-22), is delivered with cash on delivery, and that cash lands in the
 *    cashier's open shift.
 * 2. A supplier's portal user cannot fetch any record of another supplier by changing ids.
 *
 * The sign-in code is read from the API's development log (the SMS log masks it): set
 * E2E_API_LOG to the file the API writes (e.g. /tmp/api.log). Run it against its own database:
 * E2E_EXIT_CHECK=1 E2E_API_LOG=… pnpm exec playwright test e2e/exit-phase5.spec.ts.
 */
test.skip(!process.env.E2E_EXIT_CHECK, "Set E2E_EXIT_CHECK=1 to run the phase-5 exit check");
test.skip(({ isMobile }) => isMobile, "Runs once; the customer part opens its own phone");
test.beforeAll(requirePassword);

// --- The independent calculation (integer paisa, half-up as in docs/07 §1) ----------------
const divHalfUp = (numerator: number, denominator: number) =>
  Math.floor((2 * numerator + denominator) / (2 * denominator));
const vatFromInclusive = (gross: number, bp: number) => divHalfUp(gross * bp, 10_000 + bp);

const PRICE = 11_500; // ৳115 a soap, 15 % VAT included: ৳15 of it is VAT.
const VAT_BP = 1500;
const FEE = 3_000; // ৳30 home delivery, VAT at the business's standard rate (VAT-22).
const QTY = 2_000;

type Api = ReturnType<typeof apiOf>;

/**
 * A supplier with a posted goods receipt, a posted return against it and a cash payment, and a
 * portal user. (A purchase order needs a second person to approve it, so posted documents are
 * what the isolation check reads.)
 */
async function supplierWithDocuments(
  api: Api,
  name: string,
  variantId: string,
  qtyMilli: number,
  safeId: string,
) {
  const supplier = await api.post<{ id: string }>("/suppliers", { id: uuidv7(), name });
  const receipt = await api.post<{ id: string }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier.id,
    supplierInvoiceNo: `INV-${Date.now()}`,
    lines: [{ variantId, qtyMilli, costPaisa: 8_000 }],
  });
  await api.post(`/goods-receipts/${receipt.id}/post`, { acknowledgeWarnings: true });
  const purchaseReturn = await api.post<{ id: string }>("/purchase-returns", {
    id: uuidv7(),
    supplierId: supplier.id,
    goodsReceiptId: receipt.id,
    reason: "damaged",
    lines: [{ variantId, qtyMilli: 1_000 }],
  });
  await api.post(`/purchase-returns/${purchaseReturn.id}/post`, {});
  const payment = await api.post<{ id: string }>("/supplier-payments", {
    id: uuidv7(),
    supplierId: supplier.id,
    method: "cash",
    cashAccountId: safeId,
    amountPaisa: 10_000,
    allocations: [{ goodsReceiptId: receipt.id, amountPaisa: 10_000 }],
  });
  const phone = `0185${String(Date.now()).slice(-7)}`;
  const user = await api.post<{ temporaryPassword?: string }>(`/suppliers/${supplier.id}/users`, {
    id: uuidv7(),
    name: `${name} clerk`,
    phone,
  });
  return {
    id: supplier.id,
    receiptId: receipt.id,
    returnId: purchaseReturn.id,
    paymentId: payment.id,
    phone,
    temporaryPassword: user.temporaryPassword ?? "",
  };
}

/** The six-digit code the API's development SMS logger wrote after `from`. */
function codeAfter(from: number): string {
  const log = readFileSync(process.env.E2E_API_LOG ?? "", "utf8").slice(from);
  const code = /(\d{6}) is your/.exec(log)?.[1];
  if (!code) throw new Error("No sign-in code in E2E_API_LOG");
  return code;
}

async function portalSignIn(
  request: APIRequestContext,
  origin: string,
  phone: string,
  temporary: string,
) {
  const headers = { Origin: origin, "X-Client": "web" };
  const from = apiLogMark();
  const login = await request.post("/api/v1/auth/login", {
    headers,
    data: { identifier: phone, password: temporary, audience: "supplier" },
  });
  expect(login.ok(), await login.text()).toBe(true);
  // AUTH-13: the portal sign-in finishes with the code sent by SMS.
  if (((await login.json()) as { data: { twoStep?: boolean } }).data.twoStep) {
    const verify = await request.post("/api/v1/auth/login/verify", {
      headers,
      data: { identifier: phone, code: await smsCodeAfter(from, phone), client: "web" },
    });
    expect(verify.ok(), await verify.text()).toBe(true);
  }
  const change = await request.post("/api/v1/auth/password", {
    headers,
    data: { currentPassword: temporary, newPassword: `Portal-${Date.now()}!x` },
  });
  expect(change.ok(), await change.text()).toBe(true);
  return (path: string) => request.get(`/api/v1${path}`, { headers });
}

test("phase 5: a phone order becomes a sale, is delivered and its cash lands in the shift; suppliers stay apart", async ({
  page,
  browser,
}) => {
  test.setTimeout(600_000);
  if (!process.env.E2E_API_LOG) throw new Error("Set E2E_API_LOG to the API's log file");
  await signIn(page);
  const origin = new URL(page.url()).origin;
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ user: { id: string; name: string }; branches: { id: string }[] }>(
    "/auth/me",
  );
  branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("The owner has no branch");
  // The shop charges VAT: a fresh database's business is not yet VAT-registered.
  let business = await api.get<{
    vatRegistered: boolean;
    defaultVatRateBp: number;
    bin: string | null;
    updatedAt: string;
  }>("/business");
  if (!business.vatRegistered)
    business = await api.patch("/business", {
      vatRegistered: true,
      ...(business.bin ? {} : { bin: "0001234560101" }),
      ifUnmodifiedSince: business.updatedAt,
    });
  expect(business.vatRegistered).toBe(true);
  const feeVatBp = business.defaultVatRateBp;

  // --- Set-up: a VAT-able soap shown online, two suppliers, the branch delivering -----------
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  let [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  category ??= await api.post<{ id: string }>("/categories", {
    id: uuidv7(),
    name: `Exit5 grocery ${Date.now()}`,
  });
  const name = `Exit5 soap ${Date.now()}`;
  const variantId = uuidv7();
  const product = await api.post<{ slug: string }>("/products", {
    id: uuidv7(),
    name,
    categoryId: category.id,
    baseUnitId: (units.find((unit) => unit.code === "pc") ?? units[0])?.id,
    saleType: "piece",
    vatRateBp: VAT_BP,
    isOnline: true,
    variants: [{ id: variantId, name, pricePaisa: PRICE, mrpPaisa: PRICE, isDefault: true }],
  });
  const cashAccounts =
    await api.get<{ id: string; type: string; branch: { id: string } }[]>("/cash-accounts");
  const safe = cashAccounts.find((row) => row.type === "safe" && row.branch.id === branchId);
  if (!safe) throw new Error("The branch has no safe");
  const supplierA = await supplierWithDocuments(
    api,
    `Exit5 supplier A ${Date.now()}`,
    variantId,
    20_000,
    safe.id,
  );
  const supplierB = await supplierWithDocuments(
    api,
    `Exit5 supplier B ${Date.now()}`,
    variantId,
    5_000,
    safe.id,
  );
  const area = `Exit5 area ${Date.now()}`;
  await api.put(`/settings/online.enabled`, { value: true, branchId });
  await api.put(`/settings/online.riderCashLimitPaisa`, { value: 0, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: FEE,
    minOrderPaisa: 0,
    nextDayEnabled: true,
  });
  const stockBefore = await api.get<{ onHandMilli: number }>(`/stock/variants/${variantId}`);

  // --- 1. The customer orders on a phone ---------------------------------------------------
  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  const shopper = await phone.newPage();
  await shopper.goto("/sign-in?next=%2F");
  await shopper.getByLabel("Mobile number").fill(`0179${String(Date.now()).slice(-7)}`);
  const logFrom = readFileSync(process.env.E2E_API_LOG, "utf8").length;
  await shopper.getByRole("button", { name: "Send me a code" }).click();
  await expect(shopper.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await expect.poll(() => codeAfter(logFrom), { timeout: 15_000 }).toMatch(/^\d{6}$/);
  await shopper.getByLabel("Code").fill(codeAfter(logFrom));
  await shopper.getByRole("button", { name: "Sign in" }).click();
  await shopper.waitForLoadState("networkidle");

  await shopper.goto(`/p/${product.slug}`);
  const choose = shopper.getByRole("heading", { name: "Choose your shop" });
  if (await choose.isVisible().catch(() => false))
    await shopper.getByRole("button").filter({ hasText: /\S/ }).first().click();
  await shopper
    .getByRole("button", { name: `Add ${name} to the cart` })
    .first()
    .click();
  await shopper
    .getByRole("button", { name: `One more ${name}` })
    .first()
    .click();
  await expect(shopper.getByRole("group", { name: `Quantity of ${name}` }).first()).toContainText(
    "2",
  );

  await shopper.goto("/checkout");
  await shopper.getByLabel("House and road").fill("House 5, Road 1");
  await shopper.getByLabel("Area or union").fill(area);
  await shopper.getByRole("radio", { name: /^Next day/ }).check();
  await expect(shopper.getByText(/^Expected by/)).toBeVisible({ timeout: 30_000 });
  await shopper.getByRole("button", { name: "Place order" }).click();
  await expect(shopper).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const orderId = shopper.url().split("/").pop() ?? "";
  await phone.close();

  // --- Picked, packed into a sale ----------------------------------------------------------
  await page.goto(`/online-orders/${orderId}`);
  const step = (label: string) =>
    page.getByRole("button", { name: label, exact: true }).first().click();
  await step("Confirm");
  await step("Start picking");
  await page.getByLabel("Taken").fill("2");
  await page.getByRole("button", { name: "Save picking" }).last().click();
  await expect(page.getByText("Picking saved")).toBeVisible();
  await page.getByRole("button", { name: "Pack (makes the sale)" }).last().click();
  await expect(page.getByText(/^Packed; sale \S+ made$/)).toBeVisible();

  const packed = await api.get<{ sale: { id: string } | null; codDuePaisa: number }>(
    `/orders/${orderId}`,
  );
  if (!packed.sale) throw new Error("Packing made no sale");
  const sale = await api.get<{
    lines: { variant: { id: string }; qtyMilli: number; vatPaisa: number; vatRateBp: number }[];
    charges: { type: string; amountPaisa: number; vatPaisa: number }[];
    totals: { vatPaisa: number; totalPaisa: number };
    vatBreakdown: { vatRateBp: number; vatPaisa: number }[];
  }>(`/sales/${packed.sale.id}`);
  const lineVat = vatFromInclusive(PRICE * 2, VAT_BP);
  const feeVat = vatFromInclusive(FEE, feeVatBp);
  expect(sale.lines).toEqual([
    expect.objectContaining({
      variant: expect.objectContaining({ id: variantId }),
      qtyMilli: QTY,
      vatRateBp: VAT_BP,
      vatPaisa: lineVat,
    }),
  ]);
  expect(sale.charges).toEqual([
    expect.objectContaining({ type: "delivery", amountPaisa: FEE, vatPaisa: feeVat }),
  ]);
  expect(sale.totals).toMatchObject({ vatPaisa: lineVat + feeVat, totalPaisa: PRICE * 2 + FEE });
  // The VAT rows on the invoice add up to its VAT, the delivery's rate included (VAT-22).
  expect(sale.vatBreakdown.reduce((total, row) => total + row.vatPaisa, 0)).toBe(lineVat + feeVat);
  const stockAfter = await api.get<{ onHandMilli: number }>(`/stock/variants/${variantId}`);
  expect(stockAfter.onHandMilli).toBe(stockBefore.onHandMilli - QTY);
  expect(packed.codDuePaisa).toBe(PRICE * 2 + FEE);

  // --- Delivered with cash -----------------------------------------------------------------
  await step("Assign a rider");
  const dialog = page.getByRole("dialog");
  await dialog.locator("#rider").click();
  await page.getByRole("option", { name: new RegExp(`^${me.user.name}`) }).click();
  await dialog.getByRole("button", { name: "Assign" }).click();
  await expect(dialog).toBeHidden();
  await step("Out for delivery");
  await step("Mark delivered");
  await page.getByLabel("Cash taken").fill(String((PRICE * 2 + FEE) / 100));
  await dialog.getByRole("button", { name: "Delivered" }).click();
  await expect(dialog).toBeHidden();

  // --- The cash lands in the cashier's shift -----------------------------------------------
  await openCounter(page);
  const shiftBefore = await api.get<{ id: string; expectedCashPaisa: number | null }>(
    "/shifts/current",
  );
  await page.goto("/online-orders/cod");
  await page.getByRole("button", { name: `Take ${me.user.name}'s cash` }).click();
  const tookText = await page.getByText("The orders took").locator("xpath=..").innerText();
  const handedIn = Number((/৳([\d,]+\.\d\d)/.exec(tookText)?.[1] ?? "0").replace(/,/g, "")) * 100;
  await page.getByRole("button", { name: /in my drawer$/ }).click();
  await expect(page.getByText(`Handed in for ${me.user.name}`)).toBeVisible();
  const shiftAfter = await api.get<{ id: string; expectedCashPaisa: number | null }>(
    "/shifts/current",
  );
  expect(shiftAfter.id).toBe(shiftBefore.id);
  expect(handedIn).toBeGreaterThanOrEqual(PRICE * 2 + FEE);
  expect((shiftAfter.expectedCashPaisa ?? 0) - (shiftBefore.expectedCashPaisa ?? 0)).toBe(handedIn);
  const settled = await api.get<{ status: string; codSettledAt: string | null }>(
    `/orders/${orderId}`,
  );
  expect(settled.status).toBe("delivered");
  expect(settled.codSettledAt).not.toBeNull();

  // --- 2. Supplier A cannot reach supplier B -----------------------------------------------
  const portalContext = await browser.newContext();
  const get = await portalSignIn(
    portalContext.request,
    origin,
    supplierA.phone,
    supplierA.temporaryPassword,
  );
  // Supplier A reads its own documents...
  for (const path of [
    `/supplier-portal/goods-receipts/${supplierA.receiptId}`,
    `/supplier-portal/purchase-returns/${supplierA.returnId}`,
  ]) {
    expect((await get(path)).status(), path).toBe(200);
  }
  // ...but none of supplier B's, by any id.
  for (const path of [
    `/supplier-portal/goods-receipts/${supplierB.receiptId}`,
    `/supplier-portal/purchase-returns/${supplierB.returnId}`,
    `/supplier-portal/purchase-orders/${supplierB.receiptId}`,
    `/supplier-portal/purchase-orders/${supplierB.receiptId}/pdf`,
  ]) {
    expect((await get(path)).status(), path).toBe(404);
  }
  // The back office is closed to a supplier, whatever the id.
  for (const path of [
    `/suppliers/${supplierB.id}`,
    `/goods-receipts/${supplierB.receiptId}`,
    `/supplier-payments/${supplierB.paymentId}`,
  ]) {
    expect([401, 403], path).toContain((await get(path)).status());
  }
  // Every list and the statement hold only supplier A's.
  const ids = async (path: string) =>
    ((await (await get(path)).json()) as { data: { id: string }[] }).data.map((row) => row.id);
  expect(await ids("/supplier-portal/goods-receipts?pageSize=100")).toContain(supplierA.receiptId);
  expect(await ids("/supplier-portal/goods-receipts?pageSize=100")).not.toContain(
    supplierB.receiptId,
  );
  expect(await ids("/supplier-portal/purchase-returns?pageSize=100")).not.toContain(
    supplierB.returnId,
  );
  expect(await ids("/supplier-portal/payments?pageSize=100")).not.toContain(supplierB.paymentId);
  const me5 = (await (await get("/supplier-portal/me")).json()) as { data: { id: string } };
  expect(me5.data.id).toBe(supplierA.id);
  await portalContext.close();
});
