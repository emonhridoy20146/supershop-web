import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Phase 6 exit check (docs/PROGRESS.md): a DC receives a supplier delivery with landed cost and
 * quality check, puts it away to bins, replenishes two branches by wave pick and shipment; a
 * rebate accrues and settles; a month of payroll runs and posts; bank reconciliation completes;
 * the trial balance still balances.
 *
 * Everything is made fresh (a DC, two stores, suppliers, products, bins, a bank account, staff),
 * so the check runs against a shared database. The chain is driven through the API; the receipt,
 * a pick list of the wave, a shipment and the trial balance are also checked on screen.
 * Run: E2E_EXIT_CHECK=1 pnpm exec playwright test e2e/exit-phase6.spec.ts.
 */
test.skip(!process.env.E2E_EXIT_CHECK, "Set E2E_EXIT_CHECK=1 to run the phase-6 exit check");
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");
test.beforeAll(requirePassword);

type Api = ReturnType<typeof apiOf>;
interface Ref {
  id: string;
  code: string;
  name: string;
}

// --- Dates (Asia/Dhaka business days) --------------------------------------------------------
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const month = today.slice(0, 7);
const year = Number(today.slice(0, 4));
const monthNo = Number(today.slice(5, 7));
const monthEnd = `${month}-${String(new Date(Date.UTC(year, monthNo, 0)).getUTCDate()).padStart(2, "0")}`;
/** `YYYY-MM` of last month: payroll runs for a month that has ended. */
const lastMonth =
  monthNo === 1 ? `${year - 1}-12` : `${year}-${String(monthNo - 1).padStart(2, "0")}`;
const printedToday = `${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}`;

// --- The delivery and the independent figures (integer paisa / milli-units) ------------------
const SOAP = { qty: 40_000, cost: 4_000 }; // 40 × ৳40 = ৳1,600
const TEA = { qty: 20_000, cost: 10_000 }; // 20 × ৳100 = ৳2,000
const RECEIPT_VALUE = 360_000; // ৳3,600
const FREIGHT = 9_000; // ৳90 by value: ৳40 to soap (1,600/3,600), ৳50 to tea (2,000/3,600)
const FREIGHT_SOAP = 4_000;
const FREIGHT_TEA = 5_000;
const SOAP_AVG = 4_100; // (160,000 + 4,000) / 40
const TEA_AVG = 10_250; // (200,000 + 5,000) / 20
const QUARANTINED = 4_000; // soap held at the quality check, then released
/** What each store asks the DC for. */
const ASKS = [
  { soap: 10_000, tea: 5_000 },
  { soap: 12_000, tea: 6_000 },
] as const;
const REBATE_BP = 200; // 2 % of the month's net purchases
const REBATE = 7_200; // 2 % of ৳3,600
const STAFF = [
  { basic: 1_200_000, houseRent: 600_000 },
  { basic: 1_000_000, houseRent: 500_000 },
] as const;
const BANK_OPENING = 10_000_000; // ৳1,00,000
const BANK_CHARGE = 11_500; // ৳115, on the statement only

/** As `formatBDT` shows it, grouped in lakhs: ৳2,85,374.00. */
function taka(amount: number) {
  const abs = Math.abs(amount);
  const whole = String(Math.trunc(abs / 100));
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");
  const grouped = head ? `${head},${whole.slice(-3)}` : whole;
  return `${amount < 0 ? "-" : ""}৳${grouped}.${String(abs % 100).padStart(2, "0")}`;
}

/** A positive paisa amount as a bank prints it, without grouping: 12345 → "123.45". */
function plain(amount: number) {
  const digits = String(amount).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/** A branch with a fresh code: a letter after "B" and three random capitals or digits. */
async function newBranch(api: Api, letter: "X" | "Y" | "Z", name: string, type: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(3)))
      .map((byte) => alphabet[byte % alphabet.length])
      .join("");
    const code = `${letter}${suffix}`;
    const id = uuidv7();
    try {
      await api.post("/branches", { id, code, name: `${name} ${code}`, type });
      return { id, code, name: `${name} ${code}` } satisfies Ref;
    } catch (error) {
      if (!String(error).includes(": 409 ")) throw error;
    }
  }
  throw new Error(`No free branch code starting with ${letter}`);
}

interface JournalEntry {
  sourceType: string;
  lines: {
    account: { code: string };
    branchId: string | null;
    debitPaisa: number;
    creditPaisa: number;
  }[];
}

/** A posted journal entry, checked to balance. */
async function balancedEntry(api: Api, id: string | null, what: string) {
  expect(id, `${what} posts a journal entry`).not.toBeNull();
  const entry = await api.get<JournalEntry>(`/journal-entries/${id}`);
  const debit = entry.lines.reduce((total, line) => total + line.debitPaisa, 0);
  const credit = entry.lines.reduce((total, line) => total + line.creditPaisa, 0);
  expect(debit, `${what}: debits = credits`).toBe(credit);
  return { entry, debit };
}

async function signInAs(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Phone number or username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 60_000 });
  if (page.url().includes("change-password")) {
    const next = `${password}2`;
    await page.getByLabel(/Temporary password|Current password/).fill(password);
    await page.getByLabel("New password", { exact: true }).fill(next);
    await page.getByLabel(/Repeat/).fill(next);
    await page.getByRole("button", { name: /Change password/ }).click();
    await expect(page).not.toHaveURL(/change-password/, { timeout: 60_000 });
  }
}

interface TrialBalance {
  totalDebitPaisa: number;
  totalCreditPaisa: number;
}

test("phase 6: DC receipt → bins → wave to two stores; rebate; payroll; bank rec; books balance", async ({
  page,
  browser,
}) => {
  test.setTimeout(600_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();

  // --- Set-up: a DC and two stores, suppliers, two products --------------------------------
  const dc = await newBranch(owner, "X", "Exit6 DC", "warehouse");
  const stores = [
    await newBranch(owner, "Y", "Exit6 store", "store"),
    await newBranch(owner, "Z", "Exit6 store", "store"),
  ] as const;
  const atDc = apiOf(page, () => dc.id);
  const atStore = stores.map((store) => apiOf(page, () => store.id));

  const units = await owner.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const unitId = (units.find((unit) => unit.code === "pc") ?? units[0])?.id;
  const category = await owner.post<{ id: string }>("/categories", {
    id: uuidv7(),
    name: `Exit6 grocery ${stamp}`,
  });
  const product = async (label: string, pricePaisa: number) => {
    const variantId = uuidv7();
    const name = `Exit6 ${label} ${stamp}`;
    const created = await owner.post<{ variants: { id: string; sku: string }[] }>("/products", {
      id: uuidv7(),
      name,
      categoryId: category.id,
      baseUnitId: unitId,
      saleType: "piece",
      vatRateBp: 0,
      variants: [
        { id: variantId, name, pricePaisa, mrpPaisa: pricePaisa, isDefault: true, barcodes: [] },
      ],
    });
    const sku = created.variants[0]?.sku;
    if (!sku) throw new Error(`${name} has no SKU`);
    return { variantId, sku, name };
  };
  const soap = await product("soap", 6_000);
  const tea = await product("tea", 15_000);
  const supplier = await owner.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `Exit6 supplier ${stamp}`,
  });
  const transporter = await owner.post<{ id: string }>("/suppliers", {
    id: uuidv7(),
    name: `Exit6 transporter ${stamp}`,
  });
  // SRM-03: a monthly volume rebate of 2 % from the first taka, from this month.
  const term = await owner.post<{ id: string; accrues: boolean }>("/supplier-terms", {
    id: uuidv7(),
    supplierId: supplier.id,
    type: "volume_rebate",
    name: `Exit6 volume ${stamp}`,
    config: { period: "month", slabs: [{ fromPaisa: 0, rateBp: REBATE_BP }] },
    validFrom: `${month}-01`,
  });
  expect(term.accrues).toBe(true);

  // --- 1. Bins at the DC (WMS-02) ----------------------------------------------------------
  const locations = await atDc.get<{ id: string; type: string }[]>(`/locations?branchId=${dc.id}`);
  const floor = locations.find((location) => location.type === "floor");
  if (!floor) throw new Error("The DC has no default location");
  const zone = `Z${stamp.slice(-5)}`;
  const bins = await atDc.post<{ created: { id: string; code: string }[] }>("/bins/generate", {
    locationId: floor.id,
    zone,
    aisles: { from: 1, to: 1 },
    racks: { from: 1, to: 1 },
    shelves: { from: 1, to: 2 },
  });
  const [soapBin, teaBin] = bins.created;
  if (!soapBin || !teaBin) throw new Error("Two bins were not made");
  expect([soapBin.code, teaBin.code]).toEqual([`${zone}-01-01-1`, `${zone}-01-01-2`]);

  // --- 2. The supplier's delivery at the DC, into the binned location ----------------------
  const draft = await atDc.post<{ id: string }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier.id,
    supplierInvoiceNo: `EX6-${stamp}`,
    locationId: floor.id,
    lines: [
      { variantId: soap.variantId, qtyMilli: SOAP.qty, costPaisa: SOAP.cost },
      { variantId: tea.variantId, qtyMilli: TEA.qty, costPaisa: TEA.cost },
    ],
  });
  await atDc.post(`/goods-receipts/${draft.id}/post`, { acknowledgeWarnings: true });
  const receipt = await atDc.get<{
    status: string;
    number: string;
    totalPaisa: number;
    lines: { id: string; variant: { id: string } }[];
  }>(`/goods-receipts/${draft.id}`);
  expect(receipt.status).toBe("posted");
  expect(receipt.totalPaisa).toBe(RECEIPT_VALUE);
  const lineOf = (variantId: string) => {
    const line = receipt.lines.find((entry) => entry.variant.id === variantId);
    if (!line) throw new Error("A receipt line is missing");
    return line.id;
  };

  // FIN-01: freight billed by a transporter, spread by value; all still on hand, so all in cost.
  const landed = await atDc.post<{
    capitalisedPaisa: number;
    expensedPaisa: number;
    journalEntryId: string | null;
    lines: { variant: { id: string }; amountPaisa: number; capitalisedPaisa: number }[];
  }>("/landed-costs", {
    id: uuidv7(),
    goodsReceiptId: draft.id,
    type: "freight",
    basis: "value",
    amountPaisa: FREIGHT,
    supplierId: transporter.id,
    reference: `TR-${stamp}`,
  });
  expect({ capitalised: landed.capitalisedPaisa, expensed: landed.expensedPaisa }).toEqual({
    capitalised: FREIGHT,
    expensed: 0,
  });
  const shareOf = (variantId: string) =>
    landed.lines.find((line) => line.variant.id === variantId)?.amountPaisa;
  expect([shareOf(soap.variantId), shareOf(tea.variantId)]).toEqual([FREIGHT_SOAP, FREIGHT_TEA]);
  await balancedEntry(atDc, landed.journalEntryId, "landed cost");
  for (const [item, avg] of [
    [soap, SOAP_AVG],
    [tea, TEA_AVG],
  ] as const) {
    const stock = await atDc.get<{ avgCostPaisa?: number }>(
      `/stock/variants/${item.variantId}?branchId=${dc.id}`,
    );
    expect(stock.avgCostPaisa, `${item.name}: average cost with freight`).toBe(avg);
  }

  // WMS-09: quality check — tea accepted; soap partly quarantined, then released to stock.
  await atDc.post("/quality-checks", {
    id: uuidv7(),
    goodsReceiptItemId: lineOf(tea.variantId),
    result: "accept",
    qtyMilli: TEA.qty,
  });
  await atDc.post("/quality-checks", {
    id: uuidv7(),
    goodsReceiptItemId: lineOf(soap.variantId),
    result: "accept",
    qtyMilli: SOAP.qty - QUARANTINED,
  });
  const held = await atDc.post<{ id: string }>("/quality-checks", {
    id: uuidv7(),
    goodsReceiptItemId: lineOf(soap.variantId),
    result: "quarantine",
    qtyMilli: QUARANTINED,
    reason: "Exit6: four packs damp",
  });
  const quality = await atDc.get<{
    lines: {
      variant: { id: string };
      acceptedMilli: number;
      quarantinedMilli: number;
      uncheckedMilli: number;
    }[];
  }>(`/quality-checks/receipts/${draft.id}`);
  expect(quality.lines.map((line) => line.uncheckedMilli)).toEqual([0, 0]);
  expect(quality.lines.find((line) => line.variant.id === soap.variantId)).toMatchObject({
    acceptedMilli: SOAP.qty - QUARANTINED,
    quarantinedMilli: QUARANTINED,
  });
  const released = await atDc.post<{ releasedTo: string | null }>(
    `/quality-checks/${held.id}/release`,
    { to: "stock", note: "Exit6: dry, fine to sell" },
  );
  expect(released.releasedTo).toBe("stock");

  // WMS-03: every open put-away task into its bin (the released soap waits as its own task).
  const binFor = new Map([
    [soap.variantId, soapBin],
    [tea.variantId, teaBin],
  ]);
  for (const [item, qty, tasksExpected] of [
    [soap, SOAP.qty, 2],
    [tea, TEA.qty, 1],
  ] as const) {
    const tasks = await atDc.get<{ id: string; qtyMilli: number }[]>(
      `/putaway-tasks?status=open&branchId=${dc.id}&variantId=${item.variantId}`,
    );
    expect(tasks, `${item.name}: open put-away tasks`).toHaveLength(tasksExpected);
    expect(tasks.reduce((total, task) => total + task.qtyMilli, 0)).toBe(qty);
    for (const task of tasks) {
      const done = await atDc.post<{ status: string }>(`/putaway-tasks/${task.id}/complete`, {
        binId: binFor.get(item.variantId)?.id,
      });
      expect(done.status).toBe("done");
    }
  }
  const binHolds = async (binId: string, variantId: string) => {
    const detail = await atDc.get<{ stock: { variant: { id: string }; qtyMilli: number }[] }>(
      `/bins/${binId}`,
    );
    return detail.stock
      .filter((line) => line.variant.id === variantId)
      .reduce((total, line) => total + line.qtyMilli, 0);
  };
  expect(await binHolds(soapBin.id, soap.variantId)).toBe(SOAP.qty);
  expect(await binHolds(teaBin.id, tea.variantId)).toBe(TEA.qty);

  // The receipt on screen: posted, with the freight added later.
  await page.goto(`/purchasing/receipts/${draft.id}`);
  await expect(page.getByText(receipt.number).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Landed costs added later")).toBeVisible({ timeout: 60_000 });

  // --- 3. Two stores ask; the DC approves both (WMS-04) ------------------------------------
  const transfers: string[] = [];
  const requests: string[] = [];
  for (const [index, store] of stores.entries()) {
    const api = atStore[index];
    const ask = ASKS[index];
    if (!api || !ask) throw new Error("A store is missing");
    const request = await api.post<{ id: string }>("/replenishments", {
      id: uuidv7(),
      fromBranchId: dc.id,
      toBranchId: store.id,
      note: `Exit6 ${stamp}`,
      lines: [
        { variantId: soap.variantId, requestedMilli: ask.soap },
        { variantId: tea.variantId, requestedMilli: ask.tea },
      ],
    });
    const sent = await api.post<{
      status: string;
      lines: { id: string; requestedMilli: number }[];
    }>(`/replenishments/${request.id}/submit`, {});
    expect(sent.status).toBe("requested");
    const approved = await atDc.post<{ status: string; transfer: { id: string } | null }>(
      `/replenishments/${request.id}/approve`,
      {
        lines: sent.lines.map((line) => ({ itemId: line.id, approvedMilli: line.requestedMilli })),
      },
    );
    expect(approved.status).toBe("approved");
    if (!approved.transfer) throw new Error("Approval made no transfer");
    transfers.push(approved.transfer.id);
    requests.push(request.id);
  }

  // --- 4. One wave picks for both stores (WMS-05) ------------------------------------------
  interface PickList {
    id: string;
    number: string;
    waveNo: number | null;
    status: string;
    transfer: { id: string; toBranch: { id: string } } | null;
    lines: {
      id: string;
      qtyMilli: number;
      bin: { code: string } | null;
      variant: { id: string; sku: string };
    }[];
  }
  const wave = await atDc.post<PickList[]>("/pick-lists", { transferIds: transfers });
  expect(wave).toHaveLength(2);
  const waveNo = wave[0]?.waveNo ?? null;
  expect(waveNo, "two transfers make a wave").not.toBeNull();
  expect(wave.map((list) => list.waveNo)).toEqual([waveNo, waveNo]);
  expect(new Set(wave.map((list) => list.transfer?.toBranch.id))).toEqual(
    new Set(stores.map((store) => store.id)),
  );
  for (const list of wave) {
    for (const line of list.lines) {
      // Lines come from the bins the goods were put away into.
      expect(line.bin?.code).toBe(binFor.get(line.variant.id)?.code);
      await atDc.post(`/pick-lists/${list.id}/lines/${line.id}/pick`, {
        pickedMilli: line.qtyMilli,
        binCode: line.bin?.code,
        productCode: line.variant.sku,
      });
    }
    expect((await atDc.post<PickList>(`/pick-lists/${list.id}/complete`, {})).status).toBe(
      "picked",
    );
    expect((await atDc.post<PickList>(`/pick-lists/${list.id}/pack`, {})).status).toBe("packed");
  }
  const soapAsked = ASKS[0].soap + ASKS[1].soap;
  const teaAsked = ASKS[0].tea + ASKS[1].tea;
  expect(await binHolds(soapBin.id, soap.variantId)).toBe(SOAP.qty - soapAsked);
  expect(await binHolds(teaBin.id, tea.variantId)).toBe(TEA.qty - teaAsked);

  // The wave on screen.
  const firstList = wave[0];
  if (!firstList) throw new Error("No pick list");
  await page.goto(`/warehouse/picking/${firstList.id}`);
  await expect(page.getByText(firstList.number).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(`#${waveNo}`).first()).toBeVisible();

  // --- 5. Shipped on one vehicle, received at each store (WMS-06, 07) ----------------------
  const vehicle = await atDc.post<{ id: string; regNo: string }>("/vehicles", {
    id: uuidv7(),
    regNo: `EXIT6 TA ${stamp}`,
    type: "van",
    branchId: dc.id,
  });
  interface Shipment {
    id: string;
    number: string;
    status: string;
    gatePassNo: string | null;
    toBranch: { id: string };
    lines: {
      itemId: string;
      variant: { id: string };
      dispatchedMilli: number | null;
      receivedMilli: number | null;
    }[];
    discrepancies: unknown[];
  }
  const shipments: Shipment[] = [];
  for (const [index, transferId] of transfers.entries()) {
    const store = stores[index];
    const api = atStore[index];
    if (!store || !api) throw new Error("A store is missing");
    const made = await atDc.post<Shipment>("/shipments", {
      id: uuidv7(),
      transferId,
      vehicleId: vehicle.id,
      driverName: "Karim Mia",
      driverPhone: "01712345678",
    });
    expect(made.status).toBe("packed");
    const sent = await atDc.post<Shipment>(`/shipments/${made.id}/dispatch`, {});
    expect(sent.status).toBe("dispatched");
    expect(sent.gatePassNo).toMatch(/^GP-/);
    const received = await api.post<Shipment>(`/shipments/${made.id}/receive`, {
      lines: sent.lines.map((line) => ({
        itemId: line.itemId,
        receivedMilli: line.dispatchedMilli ?? 0,
      })),
    });
    expect(received.status).toBe("received");
    expect(received.toBranch.id).toBe(store.id);
    expect(received.discrepancies).toEqual([]);
    shipments.push(received);

    // The store holds what it asked for, at the DC's landed cost.
    const ask = ASKS[index];
    for (const [item, qty, avg] of [
      [soap, ask?.soap, SOAP_AVG],
      [tea, ask?.tea, TEA_AVG],
    ] as const) {
      const stock = await api.get<{ onHandMilli: number; avgCostPaisa?: number }>(
        `/stock/variants/${item.variantId}?branchId=${store.id}`,
      );
      expect(
        { onHand: stock.onHandMilli, avg: stock.avgCostPaisa },
        `${item.name} at ${store.code}`,
      ).toEqual({ onHand: qty, avg });
    }
    const request = await api.get<{ status: string }>(`/replenishments/${requests[index]}`);
    expect(request.status).toBe("received");
  }
  for (const [item, left] of [
    [soap, SOAP.qty - soapAsked],
    [tea, TEA.qty - teaAsked],
  ] as const) {
    const stock = await atDc.get<{ onHandMilli: number }>(
      `/stock/variants/${item.variantId}?branchId=${dc.id}`,
    );
    expect(stock.onHandMilli, `${item.name} left at the DC`).toBe(left);
  }

  // A shipment on screen: the gate pass, the vehicle, the store.
  const shown = shipments[1];
  if (!shown?.gatePassNo) throw new Error("No shipment");
  await page.goto(`/warehouse/shipments/${shown.id}`);
  await expect(page.getByText(shown.number).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(shown.gatePassNo).first()).toBeVisible();
  await expect(page.getByText(vehicle.regNo).first()).toBeVisible();
  await expect(page.getByText(stores[1].name).first()).toBeVisible();

  // --- 6. The month's rebate accrues and is settled with a debit note (SRM-04) -------------
  const run = await owner.post<{
    accrued: {
      id: string;
      term: { id: string };
      basisPaisa: number;
      amountPaisa: number;
      journalEntryId: string | null;
    }[];
  }>("/rebates/accrue", { periodFrom: `${month}-01`, periodTo: monthEnd, supplierId: supplier.id });
  const accrual = run.accrued.find((row) => row.term.id === term.id);
  if (!accrual) throw new Error("The volume rebate did not accrue");
  expect({ basis: accrual.basisPaisa, amount: accrual.amountPaisa }).toEqual({
    basis: RECEIPT_VALUE,
    amount: REBATE,
  });
  await balancedEntry(owner, accrual.journalEntryId, "rebate accrual");
  const settled = await atDc.post<{
    accrual: { settledPaisa: number; outstandingPaisa: number };
    debitNote: {
      amountPaisa: number;
      rebateAccrualId: string | null;
      journalEntryId: string | null;
    };
  }>(`/rebates/${accrual.id}/settle`, { id: uuidv7(), note: `Exit6 ${stamp}` });
  expect(settled.accrual).toMatchObject({ settledPaisa: REBATE, outstandingPaisa: 0 });
  expect(settled.debitNote).toMatchObject({ amountPaisa: REBATE, rebateAccrualId: accrual.id });
  await balancedEntry(atDc, settled.debitNote.journalEntryId, "rebate debit note");

  // --- 7. Last month's payroll for the DC's staff: run, approved by another, paid ----------
  const joinedOn = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  for (const [index, pay] of STAFF.entries()) {
    const employee = await atDc.post<{ id: string }>("/employees", {
      id: uuidv7(),
      name: `Exit6 staff ${index + 1} ${stamp}`,
      branchId: dc.id,
      joinedOn,
      paymentMethod: "bank",
      bankName: "Sonali Bank",
      bankAccountNo: `0123${Date.now().toString().slice(-8)}${index}`,
    });
    await atDc.post(`/employees/${employee.id}/salary-structures`, {
      id: uuidv7(),
      effectiveFrom: joinedOn,
      components: [
        { component: "basic", amountPaisa: pay.basic },
        { component: "house_rent", amountPaisa: pay.houseRent },
      ],
    });
    // HRM-18: wages go to the bank only with the worker's written consent.
    await atDc.post(`/employees/${employee.id}/consents`, {
      id: uuidv7(),
      kind: "digital_wage",
      grantedOn: joinedOn,
    });
  }
  const bank = await owner.post<{ id: string; name: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "bank",
    name: `Exit6 Bank ${stamp}`,
    branchId: null,
    bankName: "Test Bank",
    accountNo: `EX6-${stamp}`,
    openingBalancePaisa: BANK_OPENING,
  });
  interface PayrollRun {
    id: string;
    status: string;
    employeeCount: number;
    grossPaisa: number;
    netPaisa: number;
    journalEntryId: string | null;
  }
  const payrollRun = await atDc.post<PayrollRun>("/payroll-runs", {
    id: uuidv7(),
    period: lastMonth,
    branchId: dc.id,
  });
  expect(payrollRun.status).toBe("draft");
  expect(payrollRun.employeeCount).toBe(STAFF.length);
  const gross = STAFF.reduce((total, pay) => total + pay.basic + pay.houseRent, 0);
  expect(payrollRun.grossPaisa).toBe(gross);

  const role = await owner.post<{ id: string }>("/roles", {
    id: uuidv7(),
    name: `Exit6 payroll approver ${stamp}`,
    permissions: [
      "dashboard.view",
      "employee.view",
      "salary.view",
      "payroll.view",
      "payroll.approve",
      "cash_account.view",
    ],
  });
  const approverName = `exit6pay${stamp.toLowerCase()}`;
  const approverPassword = `Approve-${Date.now()}!x`;
  await owner.post("/users", {
    id: uuidv7(),
    name: `Exit6 Approver ${stamp}`,
    username: approverName,
    roleIds: [role.id],
    branchIds: [dc.id],
    password: approverPassword,
  });
  const approverContext = await browser.newContext();
  const approverPage = await approverContext.newPage();
  await signInAs(approverPage, approverName, approverPassword);
  const approver = apiOf(approverPage, () => dc.id);
  const approvedRun = await approver.post<PayrollRun>(`/payroll-runs/${payrollRun.id}/approve`, {});
  expect(approvedRun.status).toBe("approved");
  const payrollEntry = await balancedEntry(atDc, approvedRun.journalEntryId, "payroll");
  expect(payrollEntry.debit, "payroll posts the month's gross").toBe(gross);
  const salaryRef = `SAL-${stamp}`;
  const paidRun = await approver.post<PayrollRun>(`/payroll-runs/${payrollRun.id}/payments`, {
    id: uuidv7(),
    method: "bank",
    cashAccountId: bank.id,
    reference: salaryRef,
  });
  expect(paidRun.status).toBe("paid");
  const net = paidRun.netPaisa;
  expect(net).toBeGreaterThan(0);
  await approverContext.close();

  // --- 8. The bank's statement: salaries matched, the charge booked, reconciled (FIN-03) ---
  const afterSalaries = BANK_OPENING - net;
  const afterCharge = afterSalaries - BANK_CHARGE;
  const csv = [
    "Date,Description,Reference,Debit,Credit,Balance",
    `${printedToday},Salary batch ${lastMonth},${salaryRef},${plain(net)},,${plain(afterSalaries)}`,
    `${printedToday},Account maintenance charge,,${plain(BANK_CHARGE)},,${plain(afterCharge)}`,
  ].join("\n");
  const origin = new URL(page.url()).origin;
  const upload = await page.request.fetch(`${origin}/api/v1/bank-statements`, {
    method: "POST",
    headers: { Origin: origin, "X-Client": "web" },
    multipart: {
      cashAccountId: bank.id,
      file: { name: "statement.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);
  const statementId = ((await upload.json()) as { data: { id: string } }).data.id;
  const matched = await owner.post<{ matched: number }>(
    `/bank-statements/${statementId}/auto-match`,
    { windowDays: 7 },
  );
  expect(matched.matched, "the salary batch matches its book entry").toBe(1);
  const statement = await owner.get<{
    openingPaisa: number;
    closingPaisa: number;
    lines: { id: string; amountPaisa: number; status: string }[];
  }>(`/bank-statements/${statementId}`);
  expect({ opening: statement.openingPaisa, closing: statement.closingPaisa }).toEqual({
    opening: BANK_OPENING,
    closing: afterCharge,
  });
  const charge = statement.lines.find((line) => line.status === "unmatched");
  expect(charge?.amountPaisa).toBe(-BANK_CHARGE);
  const accounts =
    await owner.get<{ id: string; name: string; type: string; isActive: boolean }[]>("/accounts");
  const expenses = accounts.filter((account) => account.type === "expense" && account.isActive);
  const chargeAccount = expenses.find((account) => /bank/i.test(account.name)) ?? expenses[0];
  if (!charge || !chargeAccount) throw new Error("No charge line or expense account");
  await owner.post(`/bank-statements/${statementId}/lines/${charge.id}/post`, {
    accountId: chargeAccount.id,
    memo: "Account maintenance charge",
  });
  const reconciliation = await owner.get<{ differencePaisa: number; unmatchedPaisa: number }>(
    `/bank-statements/${statementId}/reconciliation`,
  );
  expect(reconciliation).toMatchObject({ differencePaisa: 0, unmatchedPaisa: 0 });
  const reconciled = await owner.post<{ reconciledAt: string | null }>(
    `/bank-statements/${statementId}/reconcile`,
    {},
  );
  expect(reconciled.reconciledAt).not.toBeNull();

  // --- 9. The trial balance still balances: business-wide and for each new branch ----------
  const business = await owner.get<TrialBalance>("/accounts/trial-balance");
  expect(business.totalDebitPaisa, "business trial balance").toBe(business.totalCreditPaisa);
  for (const branch of [dc, ...stores]) {
    const own = await owner.get<TrialBalance>(`/accounts/trial-balance?branchId=${branch.id}`);
    expect(own.totalDebitPaisa, `${branch.code} trial balance`).toBe(own.totalCreditPaisa);
    expect(own.totalDebitPaisa, `${branch.code} has postings`).toBeGreaterThan(0);
  }

  // The report screen shows the same, balanced totals for the DC over the payroll month to today.
  const period = `from=${lastMonth}-01&to=${today}`;
  const report = await owner.get<{ totals: Record<string, number> }>(
    `/reports/trial_balance?branchId=${dc.id}&${period}`,
  );
  const debit = report.totals.debit ?? 0;
  expect(debit).toBeGreaterThan(0);
  expect(debit, "DC trial balance report").toBe(report.totals.credit);
  for (const path of [
    `/reports/trial_balance?branch=${dc.id}&${period}`,
    "/reports/trial_balance",
  ]) {
    await page.goto(path);
    const table = page.getByRole("table", { name: "Trial balance" });
    await expect(table).toBeVisible({ timeout: 60_000 });
    const totals = table.getByRole("row").last();
    if (path.includes(dc.id)) await expect(totals).toContainText(taka(debit), { timeout: 30_000 });
    const money = (await totals.getByRole("cell").allInnerTexts()).filter((text) =>
      text.includes("৳"),
    );
    expect(money.length, `totals row on ${path}`).toBeGreaterThanOrEqual(2);
    expect(money[0], `debits = credits on ${path}`).toBe(money[1]);
  }
});
