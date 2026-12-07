import { expect, test, type Browser, type Page } from "@playwright/test";
import type {
  AnalyticsResultDto,
  ApprovalRequestDto,
  CampaignDto,
  CampaignMessageDto,
  ChallanDto,
  ForecastRowDto,
  OrderOnlinePaymentDto,
  QuoteDto,
  ReorderSuggestionDto,
  SaleDto,
  SalesOrderDto,
  VariantBranchDto,
} from "@supershop/shared";
import { apiOf, productWithStock, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";
import {
  FIRST_LOAD_MS,
  LONG_TEST_MS,
  ROUND_TRIP_MS,
  payLinkOf,
  payWithBkash,
  placePhoneOrderPayingOnline,
  setUp,
} from "./online-payment-flow";

/**
 * Phase 7 exit check (docs/PROGRESS.md): a segment campaign sends through a fake channel and
 * records cost and redemptions; an online order is paid through a sandbox gateway and refunded on
 * cancel; a B2B quote becomes an order, two partial deliveries, and tax invoices; an
 * over-threshold PO needs two approvals and the creator cannot approve; forecasts feed reorder
 * suggestions; every dashboard number drills down to its rows.
 *
 * Each part makes what it needs (customers, products, staff, a rule) so it runs on a shared
 * database; the chain goes through the API and the key screens are checked on the way.
 * Run: E2E_EXIT_CHECK=1 pnpm exec playwright test e2e/exit-phase7.spec.ts.
 */
test.skip(!process.env.E2E_EXIT_CHECK, "Set E2E_EXIT_CHECK=1 to run the phase-7 exit check");
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");
test.beforeAll(requirePassword);

type Api = ReturnType<typeof apiOf>;

// --- Figures (integer paisa / milli-units) ---------------------------------------------------
/** productWithStock's shelf price: ৳60. */
const SHELF_PAISA = 6_000;
const ONE = 1_000;
/** The campaign's coupon: 5 % off, so the ৳60 soap costs ৳57. */
const COUPON_BP = 500;
const COUPON_PRICE_PAISA = 5_700;
/** The campaign job runs every minute; give it two. */
const JOB_WAIT_MS = 150_000;
const POLL_EVERY_MS = 15_000;
const LEVELS = 2;
const PHONE_DIGITS = 8;
/** "0184" and seven digits: an 11-digit mobile number. */
const B2B_PHONE_DIGITS = 7;
const OPENING_FLOAT_PAISA = 100_000;
/** B2B: five soaps ordered, three on the first truck and two on the second. */
const B2B_QTY = 5_000;
const FIRST_TRUCK = 3_000;
const SECOND_TRUCK = 2_000;
const TERMS_DAYS = 30;
const CREDIT_LIMIT_PAISA = 1_000_000;
const QUOTE_VALID_DAYS = 7;
const MS_PER_DAY = 86_400_000;
/** PO approval: from ৳10,00,000; 300 units at ৳4,000 is ৳12,00,000. */
const RULE_FROM_PAISA = 100_000_000;
const PO_QTY = 300_000;
const PO_COST_PAISA = 400_000;
const RULE_PRIORITY = 1_000;
const STAMP_RADIX = 36;
const DAYS_BACK = 29;
const APPROVER_PERMISSIONS = [
  "dashboard.view",
  "notification.view",
  "branch.view",
  "approval.view",
  "po.view",
  "po.approve",
  "supplier.view",
  "product.view",
  "cost.view",
];

const dhakaDate = (offsetDays: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(Date.now() + offsetDays * MS_PER_DAY),
  );

/** A header action is a button on wide screens and sits in "More actions" otherwise. */
async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) await page.getByRole("button", { name: "More actions" }).click();
  await button
    .or(page.getByRole("menuitem", { name, exact: true }))
    .first()
    .click();
}

/** Opens a shift on the branch's first counter when none is open (the POS sale needs one). */
async function ensureShift(api: Api, branchId: string) {
  const open = await api.get<{ id: string } | null>("/shifts/current");
  if (open) return;
  const terminals = await api.get<{ id: string; branch: { id: string } }[]>("/terminals");
  await api.post("/shifts", {
    id: uuidv7(),
    terminalId: terminals.find((row) => row.branch.id === branchId)?.id,
    openingFloatPaisa: OPENING_FLOAT_PAISA,
  });
}

// --- 1. Segment campaign ---------------------------------------------------------------------

test("a segment campaign sends through the fake channel and records cost and redemptions", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS + JOB_WAIT_MS);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const branchApi = apiOf(page, () => branchId);
  const stamp = String(Date.now());
  const customer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E exit member ${stamp}`,
    phone: `017${stamp.slice(-PHONE_DIGITS)}`,
  });
  await api.post("/consents", {
    id: uuidv7(),
    customerId: customer.id,
    purpose: "marketing",
    channel: "sms",
    action: "grant",
    source: "staff",
  });
  const segment = await api.post<{ id: string; name: string }>("/segments", {
    id: uuidv7(),
    name: `E2E exit list ${stamp}`,
    isDynamic: false,
  });
  await api.post(`/segments/${segment.id}/members`, { action: "add", customerIds: [customer.id] });
  const promotion = await api.post<{ id: string }>("/promotions", {
    id: uuidv7(),
    name: `E2E exit coupon ${stamp}`,
    config: { type: "percent", percentBp: COUPON_BP },
    startsAt: new Date(Date.now() - ROUND_TRIP_MS).toISOString(),
    appliesToAll: true,
    couponOnly: true,
  });
  const campaign = await api.post<CampaignDto>("/campaigns", {
    id: uuidv7(),
    name: `E2E exit campaign ${stamp}`,
    segmentId: segment.id,
    channel: "sms",
    text: "Hi {name}, 5% off with {coupon}",
    promotionId: promotion.id,
  });
  try {
    await api.post(`/campaigns/${campaign.id}/actions`, { action: "launch" });

    // The job sends it through the development SMS provider and records what it cost.
    await expect
      .poll(async () => (await api.get<CampaignDto>(`/campaigns/${campaign.id}`)).stats.sent, {
        timeout: JOB_WAIT_MS,
        intervals: [POLL_EVERY_MS],
      })
      .toBe(1);
    const [message] = await api.get<CampaignMessageDto[]>(`/campaigns/${campaign.id}/messages`);
    const code = message?.couponCode;
    if (!code) throw new Error("The message carries no personal coupon");
    const sent = await api.get<CampaignDto>(`/campaigns/${campaign.id}`);
    expect(sent.stats.costPaisa).toBeGreaterThan(0);

    // The member redeems the coupon at the counter: the server prices ৳60 at 5 % off.
    await ensureShift(branchApi, branchId);
    await branchApi.post("/sales", {
      id: uuidv7(),
      customerId: customer.id,
      lines: [{ id: uuidv7(), variantId, qtyMilli: ONE }],
      couponCodes: [code],
      payments: [{ method: "cash", amountPaisa: COUPON_PRICE_PAISA }],
      expectedTotalPaisa: COUPON_PRICE_PAISA,
    });
    const redeemed = await api.get<CampaignDto>(`/campaigns/${campaign.id}`);
    expect(redeemed.stats).toMatchObject({ recipients: 1, sent: 1, couponsRedeemed: 1 });
    expect(SHELF_PAISA).toBeGreaterThan(COUPON_PRICE_PAISA);

    // The campaign's page shows the same results.
    await page.goto(`/marketing/campaigns/${campaign.id}`);
    await page.getByRole("tab", { name: "Results" }).click({ timeout: FIRST_LOAD_MS });
    const recipients = page.getByRole("list", { name: "Recipients" });
    await expect(
      recipients.getByRole("listitem").filter({ hasText: customer.name }).getByText("Sent"),
    ).toBeVisible();
  } finally {
    await api.patch(`/segments/${segment.id}`, {
      name: segment.name,
      isDynamic: false,
      isActive: false,
    });
  }
});

// --- 2. Online payment, refunded on cancel ---------------------------------------------------

test("an online order paid through the sandbox gateway is refunded when cancelled", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  const setup = await setUp(page);
  try {
    const orderId = await placePhoneOrderPayingOnline(page, setup);
    await payWithBkash(browser, await payLinkOf(setup, orderId));
    const paid = await setup.api.get<{ onlinePayment: OrderOnlinePaymentDto | null }>(
      `/orders/${orderId}`,
    );
    const paidPaisa = paid.onlinePayment?.paidPaisa ?? 0;
    expect(paid.onlinePayment?.status).toBe("paid");
    expect(paidPaisa).toBeGreaterThan(0);

    // Cancelled from its page: everything paid goes back through the gateway.
    await page.reload();
    await headerAction(page, "Cancel order");
    const confirm = page.getByRole("dialog");
    await confirm.getByLabel("Reason", { exact: false }).fill("Customer changed their mind");
    await confirm.getByRole("button", { name: "Cancel the order" }).click();
    await expect
      .poll(
        async () =>
          (
            await setup.api.get<{ status: string; onlinePayment: OrderOnlinePaymentDto | null }>(
              `/orders/${orderId}`,
            )
          ).onlinePayment?.refundedPaisa,
        { timeout: ROUND_TRIP_MS },
      )
      .toBe(paidPaisa);
    await page.reload();
    await expect(page.getByText("Refunded online")).toBeVisible({ timeout: FIRST_LOAD_MS });
  } finally {
    await setup.api.put("/settings/payments.onlineGateways", {
      value: [],
      branchId: setup.branchId,
    });
  }
});

// --- 3. B2B: quote → order → two partial deliveries → tax invoices --------------------------

test("a B2B quote becomes an order, two partial deliveries and their tax invoices", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-PHONE_DIGITS);
  const customerId = uuidv7();
  await api.post("/b2b/customers", {
    newCustomer: {
      id: customerId,
      name: `E2E Exit Store ${stamp}`,
      phone: `0184${stamp.slice(-B2B_PHONE_DIGITS)}`,
    },
    legalName: `E2E Exit Store ${stamp} Ltd`,
    branchId,
    paymentTermsDays: TERMS_DAYS,
    addresses: [
      {
        id: uuidv7(),
        label: "Shop",
        address: { line: "7 Bazar Road", area: "Sadar" },
        isDefault: true,
      },
    ],
  });
  await api.post("/credit-accounts", {
    customerId,
    limitPaisa: CREDIT_LIMIT_PAISA,
    reason: "Wholesale terms",
    termsDays: TERMS_DAYS,
  });

  // The quote at the company's own price: sent, accepted, made an order.
  const quote = await api.post<QuoteDto>("/b2b/quotes", {
    id: uuidv7(),
    customerId,
    validUntil: dhakaDate(QUOTE_VALID_DAYS),
    lines: [{ variantId, qtyMilli: B2B_QTY }],
  });
  expect(quote.needsApproval).toBe(false);
  await api.post(`/b2b/quotes/${quote.id}/send`, {});
  await api.post(`/b2b/quotes/${quote.id}/accept`, {});
  const salesOrderId = uuidv7();
  await api.post(`/b2b/quotes/${quote.id}/convert`, { salesOrderId });
  const order = await api.get<SalesOrderDto>(`/b2b/sales-orders/${salesOrderId}`);
  expect(order.status).toBe("confirmed");

  // Two trucks, each with its own tax invoice on the company's credit account.
  const deliver = async (qtyMilli: number) => {
    const challan = await api.post<ChallanDto>("/b2b/challans", {
      id: uuidv7(),
      salesOrderId,
      lines: [{ variantId, qtyMilli }],
    });
    await api.post(`/b2b/challans/${challan.id}/deliver`, { receivedBy: "Store manager" });
    return challan;
  };
  const first = await deliver(FIRST_TRUCK);
  expect((await api.get<SalesOrderDto>(`/b2b/sales-orders/${salesOrderId}`)).status).toBe(
    "partially_delivered",
  );
  const second = await deliver(SECOND_TRUCK);
  const delivered = await api.get<SalesOrderDto>(`/b2b/sales-orders/${salesOrderId}`);
  expect(delivered.status).toBe("delivered");
  expect(delivered.lines.map((line) => line.openMilli)).toEqual([0]);
  const invoices = [first.sale, second.sale];
  expect(invoices.map((sale) => sale?.totalPaisa)).toEqual([
    (SHELF_PAISA * FIRST_TRUCK) / ONE,
    (SHELF_PAISA * SECOND_TRUCK) / ONE,
  ]);
  expect(invoices.every((sale) => sale?.dueDate)).toBe(true);

  // The order's page lists both challans; each invoice opens.
  await page.goto(`/business-sales/orders/${salesOrderId}`);
  await expect(page.getByText("Delivered").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.getByRole("tab", { name: "Challans", exact: false }).click();
  const challans = page.getByRole("list", { name: "Challans" });
  await expect(challans).toContainText(first.number);
  await expect(challans).toContainText(second.number);
  const invoiceNo = second.sale?.invoiceNo ?? "";
  await page.goto(`/business-sales/challans/${second.id}`);
  await expect(page.getByRole("link", { name: invoiceNo })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
});

// --- 4. Two-level PO approval; the creator cannot approve ------------------------------------

interface RuleDto {
  readonly id: string;
  readonly name: string;
  readonly docType: string;
  readonly priority: number;
  readonly conditions: unknown;
  readonly levels: unknown;
}

async function approverOf(browser: Browser, page: Page, branchId: string, label: string) {
  return staffMember(browser, page, branchId, {
    roleKey: `e2e-exit-${label}-${uuidv7()}`,
    permissions: APPROVER_PERMISSIONS,
    label,
  });
}

test("an over-threshold PO needs two approvals and its creator cannot approve", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = Date.now().toString(STAMP_RADIX).toUpperCase();
  const first = await approverOf(browser, page, branchId, "ExitApprover1");
  const second = await approverOf(browser, page, branchId, "ExitApprover2");
  const rule = await api.post<RuleDto>("/approvals/rules", {
    id: uuidv7(),
    name: `E2E exit large orders ${stamp}`,
    docType: "purchase_order",
    priority: RULE_PRIORITY,
    conditions: { minAmountPaisa: RULE_FROM_PAISA },
    levels: [
      { name: "Branch check", approverRoleIds: [first.role.id] },
      { name: "Finance", approverRoleIds: [second.role.id] },
    ],
  });
  try {
    const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
      id: uuidv7(),
      name: `E2E exit supplier ${stamp}`,
    });
    const order = await api.post<{ id: string }>("/purchase-orders", {
      id: uuidv7(),
      supplierId: supplier.id,
      lines: [{ variantId, qtyMilli: PO_QTY, costPaisa: PO_COST_PAISA }],
    });

    // The owner drafted it: the page says so and the API refuses their approval.
    await page.goto(`/purchasing/orders/${order.id}`);
    await expect(
      page.getByText("You drafted this order, so someone else must approve it"),
    ).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(
      api.post(`/purchase-orders/${order.id}/approve`, { acknowledgeWarnings: true }),
    ).rejects.toThrow("someone else must approve it");
    const [request] = await api.get<ApprovalRequestDto[]>(
      `/approvals/requests?refId=${order.id}&docType=purchase_order`,
    );
    if (!request) throw new Error("The order opened no approval request");
    expect(request.rule.id).toBe(rule.id);
    expect(request.levels).toHaveLength(LEVELS);

    // Level 1, then level 2 (the first approver cannot take both); the order is approved.
    const firstApi = apiOf(first.page, () => branchId);
    const secondApi = apiOf(second.page, () => branchId);
    await firstApi.post(`/approvals/requests/${request.id}/approve`, {
      comment: "Stock is low",
      acknowledgeWarnings: true,
    });
    await expect(
      firstApi.post(`/approvals/requests/${request.id}/approve`, { acknowledgeWarnings: true }),
    ).rejects.toThrow();
    expect((await api.get<{ status: string }>(`/purchase-orders/${order.id}`)).status).not.toBe(
      "approved",
    );
    await secondApi.post(`/approvals/requests/${request.id}/approve`, {
      comment: null,
      acknowledgeWarnings: true,
    });
    expect((await api.get<{ status: string }>(`/purchase-orders/${order.id}`)).status).toBe(
      "approved",
    );
    const decided = await api.get<ApprovalRequestDto>(`/approvals/requests/${request.id}`);
    expect(decided.status).toBe("approved");
    expect(decided.steps.map((step) => step.by?.name)).toEqual([first.name, second.name]);
  } finally {
    const saved = await api.get<RuleDto>(`/approvals/rules/${rule.id}`);
    await api.patch(`/approvals/rules/${rule.id}`, {
      name: saved.name,
      docType: saved.docType,
      priority: saved.priority,
      conditions: saved.conditions,
      levels: saved.levels,
      isActive: false,
    });
    await first.page.context().close();
    await second.page.context().close();
  }
});

// --- 5. Forecasts feed reorder suggestions ---------------------------------------------------

test("the demand forecast feeds the reorder suggestions", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const run = await api.post<{ variants: number; rows: number }>("/forecasting/forecasts/run", {
    branchId,
  });
  expect(run.variants, "The forecast needs sales history before today").toBeGreaterThan(0);
  // The SKU with the most forecast demand, listed at the branch so it is in the reorder run.
  const [top] = await api.get<ForecastRowDto[]>(
    `/forecasting/forecasts?branchId=${branchId}&sort=-forecast&pageSize=1`,
  );
  if (!top || top.forecastMilli <= 0) throw new Error("No SKU has forecast demand");
  const settingsPath = `/variants/${top.variant.id}/branches/${branchId}`;
  const settings = await api.get<VariantBranchDto>(settingsPath);
  await api.put(settingsPath, {
    isListed: true,
    minQtyMilli: settings.minQtyMilli,
    maxQtyMilli: settings.maxQtyMilli,
    reorderQtyMilli: settings.reorderQtyMilli,
  });
  const suggestions = await api.get<ReorderSuggestionDto[]>(
    `/reorder-suggestions?branchId=${branchId}`,
  );
  const row = suggestions.find((entry) => entry.variant.id === top.variant.id);
  expect(row?.dailySource, "Its reorder uses the forecast").toBe("forecast");
  expect(row?.suggestedQtyMilli ?? 0).toBeGreaterThan(0);
});

// --- 6. Dashboard numbers drill down to their rows -------------------------------------------

test("every executive dashboard figure drills down to its bills", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const from = dhakaDate(-DAYS_BACK);
  const to = dhakaDate(0);
  await api.post("/analytics/refresh", { from, to });
  const query = (dimension: string, filters: Record<string, string[]>) =>
    api.post<AnalyticsResultDto>("/analytics/query", {
      dataset: "sales",
      measures: ["netOfReturnsPaisa"],
      dimensions: [dimension],
      from,
      to,
      filters,
      sort: { key: "netOfReturnsPaisa", direction: "desc" },
    });
  const branch = (await query("branch", {})).rows[0]?.keys.branch;
  if (!branch?.id) throw new Error("Nothing was sold in the last 30 days");
  const category = (await query("category", { branchIds: [branch.id] })).rows.find(
    (row) => row.keys.category?.id,
  )?.keys.category;
  if (!category?.id) throw new Error("The branch sold nothing with a category");
  const product = (
    await query("product", { branchIds: [branch.id], categoryIds: [category.id] })
  ).rows.find((row) => row.keys.product?.id)?.keys.product;
  if (!product?.id) throw new Error("The category sold no product");

  await page.goto(`/analytics/executive?from=${from}&to=${to}`);
  await expect(page.getByRole("heading", { name: "Executive dashboard" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: `${branch.label}: see its categories` }).click();
  await page.getByRole("button", { name: `${category.label}: see its products` }).click();
  await page.getByRole("button", { name: `${product.label}: see its bills` }).click();
  await expect(page.getByRole("heading", { name: "Bills", exact: true })).toBeVisible();

  // The rows are the live bills that sold the product, and each opens.
  const sold = await apiOf(page, () => branch.id).get<SaleDto[]>(
    `/sales?variantId=${product.id}&from=${from}&to=${to}&status=all&sort=-soldAt`,
  );
  const bill = sold[0];
  if (!bill) throw new Error("No bill sold the product");
  const bills = page.getByRole("table", { name: "Bills that sold the product" });
  await bills.getByRole("link", { name: bill.invoiceNo }).click();
  await page.waitForURL((url) => url.pathname === `/sales/${bill.id}`);
  await expect(page.getByText(bill.invoiceNo).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
});
