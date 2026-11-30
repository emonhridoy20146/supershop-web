import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Phase 4 exit check (docs/PROGRESS.md): a month of trading is simulated through the API —
 * owner's capital, two VAT-claimed purchases at different costs, 40 cash, bKash and credit
 * bills, a cash and a credit return, a collection, a supplier payment, rent and electricity,
 * a damage write-off and a purchase return. Then the books and the reports must agree:
 *
 * 1. the trial balance balances (business and branch);
 * 2. P&L gross profit equals the gross-margin report;
 * 3. the VAT summary equals the VAT on the month's invoices less returns (and the purchases);
 * 4. credit ageing equals the sum of the customers' balances;
 * 5. stock valuation equals the Inventory account's balance.
 *
 * Each figure this run adds is also checked against an independent calculation (docs/07), and
 * the report screens must show the same totals. Run it against its own database (a fresh API
 * and web pair, never the shared dev data): E2E_EXIT_CHECK=1.
 */
test.skip(!process.env.E2E_EXIT_CHECK, "Set E2E_EXIT_CHECK=1 to run the phase-4 exit check");
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");
test.beforeAll(requirePassword);

// --- The independent calculation (integer paisa, half-up as in docs/07 §1) ----------------
const divHalfUp = (numerator: number, denominator: number) =>
  Math.floor((2 * numerator + denominator) / (2 * denominator));
const lineAmount = (unitPaisa: number, qtyMilli: number) => divHalfUp(unitPaisa * qtyMilli, 1000);
const vatFromInclusive = (gross: number, bp: number) => divHalfUp(gross * bp, 10_000 + bp);
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
/** As `formatBDT` shows it, grouped in lakhs: ৳2,85,374.00. */
function taka(amount: number) {
  const abs = Math.abs(amount);
  const whole = String(Math.trunc(abs / 100));
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");
  const grouped = head ? `${head},${whole.slice(-3)}` : whole;
  return `${amount < 0 ? "-" : ""}৳${grouped}.${String(abs % 100).padStart(2, "0")}`;
}

type Key = "tea" | "oil" | "soap";
interface Item {
  readonly pricePaisa: number;
  readonly vatRateBp: number;
  /** Purchases: quantity and cost without VAT (the input VAT is claimed, so not in cost). */
  readonly receipts: readonly { qty: number; costPaisa: number }[];
}
// Whole-taka prices: no cash rounding, so every bill's total is the sum of its lines.
const ITEMS: Record<Key, Item> = {
  tea: {
    pricePaisa: 23_000,
    vatRateBp: 1500,
    receipts: [
      { qty: 60, costPaisa: 15_000 },
      { qty: 40, costPaisa: 16_000 },
    ],
  },
  oil: { pricePaisa: 18_500, vatRateBp: 500, receipts: [{ qty: 40, costPaisa: 16_000 }] },
  soap: { pricePaisa: 5_500, vatRateBp: 1000, receipts: [{ qty: 50, costPaisa: 4_000 }] },
};
const KEYS = Object.keys(ITEMS) as Key[];
/** Weighted average cost after both receipts (docs/07 §6): (60×150 + 40×160) / 100 = ৳154. */
const AVERAGE: Record<Key, number> = { tea: 15_400, oil: 16_000, soap: 4_000 };
const vatOnCost = (item: Item, cost: number) => divHalfUp(cost * item.vatRateBp, 10_000);

type Tender = "cash" | "bkash" | "credit";
const BILLS = 40;
function billFor(index: number) {
  const lines: { key: Key; qty: number }[] = [{ key: "tea", qty: (index % 3) + 1 }];
  if (index % 2 === 0) lines.push({ key: "oil", qty: 1 });
  if (index % 4 === 1) lines.push({ key: "soap", qty: 2 });
  const slot = index % 5;
  const tender: Tender = slot <= 2 ? "cash" : slot === 3 ? "bkash" : "credit";
  return { lines, tender };
}
const lineGross = (key: Key, qty: number) => lineAmount(ITEMS[key].pricePaisa, qty * 1000);
const lineVat = (key: Key, qty: number) =>
  vatFromInclusive(lineGross(key, qty), ITEMS[key].vatRateBp);

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const month = today.slice(0, 7);
const day = (n: number) => {
  const date = `${month}-${String(n).padStart(2, "0")}`;
  return date < today ? date : today;
};

interface Report {
  rows: { cells: Record<string, string | number | null> }[];
  totals: Record<string, number>;
}
interface TrialBalance {
  rows: { account: { code: string }; balancePaisa: number }[];
  totalDebitPaisa: number;
  totalCreditPaisa: number;
}

/** Every figure the five comparisons use, read from the API. */
async function figures(api: ReturnType<typeof apiOf>, branchId: string) {
  const period = `branchId=${branchId}&from=${month}-01&to=${today}`;
  const report = (key: string, query: string) => api.get<Report>(`/reports/${key}?${query}`);
  const tb = await api.get<TrialBalance>(`/accounts/trial-balance?branchId=${branchId}`);
  const tbAll = await api.get<TrialBalance>("/accounts/trial-balance");
  const pnl = await report("profit_and_loss", period);
  const amount = (code: string) =>
    Number(pnl.rows.find((row) => row.cells.code === code)?.cells.amount ?? 0);
  const margin = await report("gross_margin", period);
  const vat = await api.get<{
    output: { netOutputVatPaisa: number };
    input: { claimableVatPaisa: number; returnsVatPaisa: number; netInputVatPaisa: number };
  }>(`/vat/summary?month=${month}&branchId=${branchId}`);
  const sales = await everything<{ status: string; totals: { vatPaisa: number } }>(
    api,
    `/sales?from=${month}-01&to=${today}`,
  );
  const returns = await everything<{ vatPaisa: number }>(
    api,
    `/sale-returns?from=${month}-01&to=${today}&branchId=${branchId}`,
  );
  const ageing = await api.get<{ totals: { outstandingPaisa: number } }>(
    `/credit-reports/ageing?branchId=${branchId}`,
  );
  const accounts = await everything<{ balancePaisa: number }>(api, "/credit-accounts?");
  const valuation = await report("stock_valuation", `branchId=${branchId}&asOf=${today}`);
  return {
    tb,
    tbAll,
    grossProfit: amount("4100") + amount("4200") - amount("5100"),
    margin: margin.totals,
    vat,
    invoiceVat: sum(
      sales.filter((sale) => sale.status === "completed").map((sale) => sale.totals.vatPaisa),
    ),
    returnVat: sum(returns.map((row) => row.vatPaisa)),
    ageing: ageing.totals.outstandingPaisa,
    balances: sum(accounts.map((account) => account.balancePaisa)),
    valuation: valuation.totals.value ?? 0,
    inventory: tb.rows.find((row) => row.account.code === "1300")?.balancePaisa ?? 0,
  };
}

/** All pages of a list endpoint. */
async function everything<T>(api: ReturnType<typeof apiOf>, path: string) {
  const rows: T[] = [];
  const glue = path.includes("?") ? (path.endsWith("?") ? "" : "&") : "?";
  for (let page = 1; ; page += 1) {
    const batch = await api.get<T[]>(`${path}${glue}page=${page}&pageSize=100`);
    rows.push(...batch);
    if (batch.length < 100) return rows;
  }
}

/** The report screen shows this total. */
async function screenShows(page: Page, path: string, label: string, amount: number) {
  await page.goto(path);
  await expect(page.getByText(taka(amount)).first(), `${label} on ${path}`).toBeVisible({
    timeout: 30_000,
  });
}

test("a simulated month keeps the books and the reports in agreement", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  if (!branch) throw new Error("No branch");
  const branchId = branch;

  // --- Set-up: VAT registration, claimable input VAT, an item category and a VAT supplier --
  const business = await api.get<{ vatRegistered: boolean; bin: string | null }>("/business");
  if (!business.vatRegistered)
    await api.patch("/business", { vatRegistered: true, bin: "000123456-0101" });
  await api.put("/settings/purchasing.inputVatRecoverable", { value: true });

  const before = await figures(api, branchId);
  const stamp = Date.now();
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const piece = units.find((unit) => unit.code === "pc")?.id ?? units[0]?.id;
  let [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  category ??= await api.post<{ id: string }>("/categories", {
    id: uuidv7(),
    name: `Grocery ${stamp}`,
  });
  const supplier = await api.post<{ id: string }>("/suppliers", {
    id: uuidv7(),
    name: `Exit wholesale ${stamp}`,
    bin: "000999111-0101",
  });
  const variant = {} as Record<Key, string>;
  for (const key of KEYS) {
    const id = uuidv7();
    await api.post("/products", {
      id: uuidv7(),
      name: `Exit ${key} ${stamp}`,
      categoryId: category.id,
      baseUnitId: piece,
      saleType: "piece",
      vatRateBp: ITEMS[key].vatRateBp,
      variants: [
        {
          id,
          name: `Exit ${key} ${stamp}`,
          pricePaisa: ITEMS[key].pricePaisa,
          isDefault: true,
          barcodes: [{ generate: true, isPrimary: true }],
        },
      ],
    });
    variant[key] = id;
  }
  const cashAccounts =
    await api.get<{ id: string; type: string; branch: { id: string } }[]>("/cash-accounts");
  const safe = cashAccounts.find((row) => row.type === "safe" && row.branch.id === branchId);
  if (!safe) throw new Error("The branch has no safe");

  // --- Day 1: owner's capital into the safe; first purchase ------------------------------
  const capital = 5_000_000;
  await api.post("/owner-transactions", {
    id: uuidv7(),
    type: "capital",
    cashAccountId: safe.id,
    amountPaisa: capital,
    businessDate: day(1),
    note: "Opening capital for the exit check",
  });
  const receive = async (round: number, date: string) => {
    const id = uuidv7();
    const lines = KEYS.flatMap((key) => {
      const receipt = ITEMS[key].receipts[round];
      if (!receipt) return [];
      const vat = vatOnCost(ITEMS[key], receipt.costPaisa) * receipt.qty;
      return [
        {
          variantId: variant[key],
          qtyMilli: receipt.qty * 1000,
          lineTotalPaisa: receipt.costPaisa * receipt.qty + vat,
          vatPaisa: vat,
        },
      ];
    });
    await api.post("/goods-receipts", {
      id,
      supplierId: supplier.id,
      supplierInvoiceNo: `EXIT-${stamp}-${round}`,
      supplierInvoiceDate: date,
      mushakNo: `6.3-${stamp}-${round}`,
      mushakDate: date,
      mushakBin: "000999111-0101",
      businessDate: date,
      lines,
    });
    await api.post(`/goods-receipts/${id}/post`, { acknowledgeWarnings: true });
    return {
      id,
      total: sum(lines.map((line) => line.lineTotalPaisa)),
      vat: sum(lines.map((line) => line.vatPaisa)),
    };
  };
  const firstReceipt = await receive(0, day(1));

  // --- Day 5: rent and electricity from the safe; day 10: the second purchase ------------
  const categories =
    await api.get<{ id: string; account: { code: string } }[]>("/expense-categories");
  const categoryFor = (code: string) => categories.find((row) => row.account.code === code)?.id;
  const expenses = [
    { code: "6100", amountPaisa: 1_200_000, payee: "Landlord" },
    { code: "6300", amountPaisa: 345_050, payee: "Palli Bidyut" },
  ];
  for (const expense of expenses)
    await api.post("/expenses", {
      id: uuidv7(),
      categoryId: categoryFor(expense.code),
      amountPaisa: expense.amountPaisa,
      cashAccountId: safe.id,
      businessDate: day(5),
      payee: expense.payee,
    });
  const secondReceipt = await receive(1, day(10));

  // --- Day 15: pay part of the first bill ------------------------------------------------
  const supplierPaid = 1_000_000;
  await api.post("/supplier-payments", {
    id: uuidv7(),
    supplierId: supplier.id,
    method: "cash",
    cashAccountId: safe.id,
    amountPaisa: supplierPaid,
    businessDate: day(15),
    allocations: [{ goodsReceiptId: firstReceipt.id, amountPaisa: supplierPaid }],
  });

  // --- Today: a shift, a credit customer and 40 bills -----------------------------------
  const open = await api.get<{ id: string } | null>("/shifts/current");
  if (!open) {
    const terminals = await api.get<{ id: string; branch: { id: string } }[]>("/terminals");
    const terminal = terminals.find((row) => row.branch.id === branchId);
    await api.post("/shifts", {
      id: uuidv7(),
      terminalId: terminal?.id,
      openingFloatPaisa: 100_000,
    });
  }
  const customer = await api.post<{ id: string }>("/customers", {
    id: uuidv7(),
    name: `Exit check store ${stamp}`,
    phone: `017${String(stamp).slice(-8)}`,
  });
  await api.post("/credit-accounts", {
    customerId: customer.id,
    limitPaisa: 2_000_000,
    reason: "Monthly account",
  });

  const sold = { tea: 0, oil: 0, soap: 0 } as Record<Key, number>;
  const expected = { gross: 0, vat: 0, cash: 0, bkash: 0, credit: 0 };
  const bills: { id: string; tender: Tender; lines: { id: string; key: Key; qty: number }[] }[] =
    [];
  for (let index = 0; index < BILLS; index += 1) {
    const bill = billFor(index);
    const lines = bill.lines.map((line) => ({ id: uuidv7(), ...line }));
    const total = sum(lines.map((line) => lineGross(line.key, line.qty)));
    const vat = sum(lines.map((line) => lineVat(line.key, line.qty)));
    const sale = await api.post<{
      id: string;
      totals: { totalPaisa: number; vatPaisa: number };
      lines: { id: string; variant: { id: string } }[];
    }>("/sales", {
      id: uuidv7(),
      lines: lines.map((line) => ({
        id: line.id,
        variantId: variant[line.key],
        qtyMilli: line.qty * 1000,
      })),
      payments: [
        {
          method: bill.tender,
          amountPaisa: total,
          ...(bill.tender === "bkash" ? { reference: `BK${stamp}${index}` } : {}),
        },
      ],
      expectedTotalPaisa: total,
      ...(bill.tender === "credit" ? { customerId: customer.id } : {}),
    });
    expect(sale.totals, `bill ${index}`).toMatchObject({ totalPaisa: total, vatPaisa: vat });
    for (const line of lines) sold[line.key] += line.qty;
    expected.gross += total;
    expected.vat += vat;
    expected[bill.tender] += total;
    bills.push({
      id: sale.id,
      tender: bill.tender,
      lines: lines.map((line) => ({
        ...line,
        id: sale.lines.find((row) => row.variant.id === variant[line.key])?.id ?? line.id,
      })),
    });
  }

  // Returns: the tea on the first cash bill and the oil on the first credit bill, back to stock.
  const returned = { tea: 0, oil: 0, soap: 0 } as Record<Key, number>;
  const returnBack = async (tender: Tender, key: Key) => {
    const bill = bills.find((row) => row.tender === tender && row.lines.some((l) => l.key === key));
    const line = bill?.lines.find((row) => row.key === key);
    if (!bill || !line) throw new Error(`No ${tender} bill with ${key}`);
    await api.post(`/sales/${bill.id}/returns`, {
      id: uuidv7(),
      lines: [{ saleItemId: line.id, qtyMilli: line.qty * 1000 }],
      reason: "Customer changed their mind",
    });
    returned[key] += line.qty;
    return { gross: lineGross(key, line.qty), vat: lineVat(key, line.qty) };
  };
  const cashReturn = await returnBack("cash", "tea");
  const creditReturn = await returnBack("credit", "oil");

  // A collection from the credit customer, a damaged soap written off, 4 oil sent back.
  const collected = 50_000;
  await api.post("/customer-payments", {
    id: uuidv7(),
    customerId: customer.id,
    method: "cash",
    amountPaisa: collected,
  });
  const damage = uuidv7();
  await api.post("/adjustments", {
    id: damage,
    reason: "damage",
    notes: "Crushed in the store room",
    lines: [{ variantId: variant.soap, qtyMilli: -1000 }],
  });
  await api.post(`/adjustments/${damage}/submit`, {});
  const purchaseReturn = await api.post<{ id: string }>("/purchase-returns", {
    id: uuidv7(),
    supplierId: supplier.id,
    goodsReceiptId: firstReceipt.id,
    reason: "damaged",
    lines: [{ variantId: variant.oil, qtyMilli: 4000 }],
  });
  await api.post(`/purchase-returns/${purchaseReturn.id}/post`, {});

  // --- The comparisons --------------------------------------------------------------------
  const after = await figures(api, branchId);
  const report = {
    trialBalance: `${after.tb.totalDebitPaisa} / ${after.tb.totalCreditPaisa}`,
    grossProfit: `${after.grossProfit} vs margin ${after.margin.margin}`,
    vat: `${after.vat.output.netOutputVatPaisa} vs invoices ${after.invoiceVat} − returns ${after.returnVat}`,
    ageing: `${after.ageing} vs balances ${after.balances}`,
    stock: `${after.valuation} vs inventory ${after.inventory}`,
  };
  test.info().annotations.push({ type: "exit-check figures", description: JSON.stringify(report) });

  // 1. The trial balance balances, for the branch and for the business.
  expect(after.tb.totalDebitPaisa, "branch trial balance").toBe(after.tb.totalCreditPaisa);
  expect(after.tbAll.totalDebitPaisa, "business trial balance").toBe(after.tbAll.totalCreditPaisa);
  // 2. P&L gross profit equals the gross-margin report.
  expect(after.grossProfit, "P&L gross profit = margin report").toBe(after.margin.margin);
  // 3. The VAT summary equals the invoices' VAT less the returns'.
  expect(after.vat.output.netOutputVatPaisa, "output VAT = invoices − returns").toBe(
    after.invoiceVat - after.returnVat,
  );
  // 4. Credit ageing equals the customers' balances.
  expect(after.ageing, "ageing = balances").toBe(after.balances);
  // 5. Stock valuation equals the Inventory account.
  expect(after.valuation, "stock valuation = inventory account").toBe(after.inventory);

  // What this run added, against the independent calculation.
  const exVat =
    expected.gross -
    expected.vat -
    (cashReturn.gross - cashReturn.vat) -
    (creditReturn.gross - creditReturn.vat);
  const netSold = (key: Key) => sold[key] - returned[key];
  const cost = sum(KEYS.map((key) => netSold(key) * AVERAGE[key]));
  const received = sum(
    KEYS.flatMap((key) => ITEMS[key].receipts.map((row) => row.qty * row.costPaisa)),
  );
  const oilBackVat = 4 * vatOnCost(ITEMS.oil, 16_000);
  expect({
    sales: after.margin.sales - (before.margin.sales ?? 0),
    cost: after.margin.cost - (before.margin.cost ?? 0),
    outputVat: after.vat.output.netOutputVatPaisa - before.vat.output.netOutputVatPaisa,
    inputVat: after.vat.input.netInputVatPaisa - before.vat.input.netInputVatPaisa,
    credit: after.balances - before.balances,
    stock: after.valuation - before.valuation,
  }).toEqual({
    sales: exVat,
    cost,
    outputVat: expected.vat - cashReturn.vat - creditReturn.vat,
    inputVat: firstReceipt.vat + secondReceipt.vat - oilBackVat,
    credit: expected.credit - creditReturn.gross - collected,
    stock: received - cost - 4 * AVERAGE.oil - AVERAGE.soap,
  });

  // The screens show the same totals.
  const period = `branch=${branchId}&from=${month}-01&to=${today}`;
  await screenShows(page, `/reports/gross_margin?${period}`, "margin", after.margin.margin ?? 0);
  await screenShows(
    page,
    `/reports/stock_valuation?branch=${branchId}&asOf=${today}`,
    "stock value",
    after.valuation,
  );
  await screenShows(
    page,
    `/reports/trial_balance?${period}`,
    "trial balance debits",
    after.tb.totalDebitPaisa,
  );
  await screenShows(
    page,
    `/vat?month=${month}&branch=${branchId}`,
    "net output VAT",
    after.vat.output.netOutputVatPaisa,
  );
  await screenShows(page, `/credit/ageing?branch=${branchId}`, "credit outstanding", after.ageing);
});
