import { expect, test, type Page } from "@playwright/test";
import {
  apiOf,
  declineLoyaltyOffer,
  openCounter,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";

/**
 * Phase 3 exit check (docs/PROGRESS.md): 200 mixed bills — a promotion, a weighed VAT-exempt
 * item, split payments, card, credit and returns — rung up on the web POS through its screens.
 * Every figure is then compared with an independent calculation written out below from
 * docs/07 (§1 rounding, §3 VAT, §4 discounts, §5 bill total, §9 returns, §10 cash): each bill's
 * total and VAT, the Z report (sales, VAT, payments by method, refunds, expected cash), the stock
 * of every item and the credit customer's balance. A second test checks scan-to-line with
 * 20,000 SKUs. Opt-in: it takes several minutes and changes the dev data (E2E_EXIT_CHECK=1).
 */
test.skip(!process.env.E2E_EXIT_CHECK, "Set E2E_EXIT_CHECK=1 to run the phase-3 exit check");
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");
test.beforeAll(requirePassword);

const BILLS = Number(process.env.E2E_EXIT_BILLS ?? 200);

// --- The independent calculation (integer paisa, half-up as in docs/07 §1) ----------------
const divHalfUp = (numerator: number, denominator: number) =>
  Math.floor((2 * numerator + denominator) / (2 * denominator));
const lineAmount = (unitPaisa: number, qtyMilli: number) => divHalfUp(unitPaisa * qtyMilli, 1000);
const percentOf = (amount: number, bp: number) => divHalfUp(amount * bp, 10_000);
const vatFromInclusive = (gross: number, bp: number) => divHalfUp(gross * bp, 10_000 + bp);
const roundCash = (amount: number) => divHalfUp(amount, 100) * 100;

interface Item {
  readonly key: "tea" | "biscuit" | "lentil" | "soap";
  readonly pricePaisa: number;
  readonly vatRateBp: number;
  readonly exempt: boolean;
  readonly promoBp: number;
}
const ITEMS: Record<Item["key"], Item> = {
  tea: { key: "tea", pricePaisa: 11_500, vatRateBp: 1500, exempt: false, promoBp: 0 },
  biscuit: { key: "biscuit", pricePaisa: 4000, vatRateBp: 1500, exempt: false, promoBp: 0 },
  lentil: { key: "lentil", pricePaisa: 13_000, vatRateBp: 500, exempt: true, promoBp: 0 },
  soap: { key: "soap", pricePaisa: 5500, vatRateBp: 1000, exempt: false, promoBp: 1000 },
};
type Tender = "cash" | "split" | "card" | "credit";

interface Bill {
  readonly lines: readonly { item: Item; qtyMilli: number }[];
  readonly tender: Tender;
  readonly returnsTea: boolean;
}

/** The bill mix: every kind of line and payment, deterministic so a failure can be replayed. */
function billFor(index: number): Bill {
  const lines: { item: Item; qtyMilli: number }[] = [
    { item: ITEMS.tea, qtyMilli: ((index % 3) + 1) * 1000 },
  ];
  if (index % 2 === 0) lines.push({ item: ITEMS.biscuit, qtyMilli: 2000 });
  if (index % 4 === 1) lines.push({ item: ITEMS.soap, qtyMilli: 1000 });
  if (index % 5 === 0) lines.push({ item: ITEMS.lentil, qtyMilli: 250 + (index % 4) * 125 });
  const slot = index % 10;
  const tender: Tender = slot <= 5 ? "cash" : slot <= 7 ? "split" : slot === 8 ? "card" : "credit";
  return { lines, tender, returnsTea: tender === "cash" && index % 25 === 3 };
}

function expected(bill: Bill) {
  let net = 0;
  let vat = 0;
  for (const { item, qtyMilli } of bill.lines) {
    const gross = lineAmount(item.pricePaisa, qtyMilli);
    const lineNet = gross - percentOf(gross, item.promoBp);
    net += lineNet;
    vat += item.exempt ? 0 : vatFromInclusive(lineNet, item.vatRateBp);
  }
  const anyCash = bill.tender === "cash" || bill.tender === "split";
  const total = anyCash ? roundCash(net) : net;
  const bkash = bill.tender === "split" ? 5000 : 0;
  return {
    net,
    vat,
    total,
    cash: anyCash ? total - bkash : 0,
    bkash,
    card: bill.tender === "card" ? total : 0,
    credit: bill.tender === "credit" ? total : 0,
  };
}

// --- Driving the POS ----------------------------------------------------------------------
async function scanLine(page: Page, code: string) {
  const scan = page.locator("#pos-scan");
  await scan.fill(code);
  await scan.press("Enter");
}

async function completeSale(page: Page) {
  await page.getByRole("button", { name: /Complete sale/ }).click();
  const done = page.getByText(/^Sale B\w+-\d+-\d{4}-\d{6} complete/);
  await expect(done).toBeVisible({ timeout: 20_000 });
  return /B\w+-\d+-\d{4}-\d{6}/.exec(await done.innerText())?.[0] ?? "";
}

test("200 mixed bills reconcile with an independent calculation", async ({ page }) => {
  test.setTimeout((BILLS * 15 + 180) * 1000);
  await signIn(page);
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;

  // A clean drawer: close this cashier's open shift (after discarding held bills).
  const open = await api.get<{ id: string } | null>("/shifts/current");
  if (open) {
    for (const held of await api.get<{ id: string }[]>("/held-carts"))
      await api.delete(`/held-carts/${held.id}`);
    await api.post(`/shifts/${open.id}/close`, {
      denominations: {},
      note: "Before the exit check",
    });
  }

  // VAT on for the check (restored at the end).
  const business = await api.get<{ vatRegistered: boolean; bin: string | null }>("/business");
  if (!business.vatRegistered)
    await api.patch("/business", { vatRegistered: true, bin: "000123456-0101" });

  try {
    // Items, stock, the 10 % promotion and a credit customer.
    const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
    const unit = (code: string) => units.find((entry) => entry.code === code)?.id ?? units[0]?.id;
    const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
    const [supplier] = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
    const stamp = Date.now();
    const variant: Record<Item["key"], { id: string; code: string; name: string }> = {} as never;
    for (const item of Object.values(ITEMS)) {
      const name = `Exit ${item.key} ${stamp}`;
      const variantId = uuidv7();
      const weighed = item.key === "lentil";
      const product = await api.post<{
        id: string;
        variants: { id: string; barcodes: { code: string }[] }[];
      }>("/products", {
        id: uuidv7(),
        name,
        categoryId: category?.id,
        baseUnitId: unit(weighed ? "kg" : "pc"),
        saleType: weighed ? "weight" : "piece",
        vatRateBp: item.vatRateBp,
        vatExempt: item.exempt,
        variants: [
          {
            id: variantId,
            name,
            pricePaisa: item.pricePaisa,
            mrpPaisa: item.pricePaisa,
            isDefault: true,
            barcodes: weighed ? [] : [{ generate: true, isPrimary: true }],
          },
        ],
      });
      variant[item.key] = {
        id: variantId,
        code: product.variants[0]?.barcodes[0]?.code ?? "",
        name,
      };
      if (item.promoBp > 0)
        await api.post("/promotions", {
          id: uuidv7(),
          name: `Exit ${item.promoBp / 100}% off ${stamp}`,
          config: { type: "percent", percentBp: item.promoBp },
          startsAt: new Date(Date.now() - 60_000).toISOString(),
          targets: [{ type: "product", id: product.id }],
        });
    }
    const receipt = await api.post<{ id: string }>("/goods-receipts", {
      id: uuidv7(),
      supplierId: supplier?.id,
      lines: Object.values(variant).map((entry) => ({
        variantId: entry.id,
        qtyMilli: 1_000_000,
        costPaisa: 1000,
      })),
    });
    await api.post(`/goods-receipts/${receipt.id}/post`, { acknowledgeWarnings: true });
    const stockBefore: Record<string, number> = {};
    for (const [key, entry] of Object.entries(variant))
      stockBefore[key] = (
        await api.get<{ onHandMilli: number }>(`/stock/variants/${entry.id}`)
      ).onHandMilli;

    const phone = `019${String(stamp % 1e8).padStart(8, "0")}`;
    const customer = await api.post<{ id: string }>("/customers", {
      id: uuidv7(),
      name: `Exit credit ${stamp}`,
      phone,
    });
    await api.post("/credit-accounts", {
      customerId: customer.id,
      limitPaisa: 100_000_000,
      reason: "Phase 3 exit check",
    });

    const scan = await openCounter(page);
    const shift = await api.get<{ id: string }>("/shifts/current");

    // The bills.
    const sold: Record<string, number> = { tea: 0, biscuit: 0, lentil: 0, soap: 0 };
    const totals = { sales: 0, vat: 0, cash: 0, bkash: 0, card: 0, credit: 0, refunds: 0 };
    let returnsCount = 0;
    const mismatches: string[] = [];
    for (let index = 0; index < BILLS; index += 1) {
      const bill = billFor(index);
      const want = expected(bill);
      for (const { item, qtyMilli } of bill.lines) {
        const entry = variant[item.key];
        if (item.key === "lentil") {
          // Weighed: found by name, then the weight on the quantity dialog (F7).
          await scan.fill(entry.name);
          await scan.press("Enter");
          await page.keyboard.press("F7");
          await page.locator("#pos-qty-input").fill((qtyMilli / 1000).toFixed(3));
          await page.getByRole("button", { name: "Set quantity" }).click();
        } else {
          await scanLine(page, qtyMilli === 1000 ? entry.code : `${qtyMilli / 1000}*${entry.code}`);
        }
        sold[item.key] = (sold[item.key] ?? 0) + qtyMilli;
      }
      if (bill.tender === "credit") {
        await page.keyboard.press("F3");
        await page.getByLabel("Mobile number or customer code").fill(phone);
        await page.getByRole("button", { name: "Find" }).click();
        await expect(page.getByText(/is on the bill/).first()).toBeVisible();
        await declineLoyaltyOffer(page);
      }
      // Pay opens once the counter has priced the bill (with the customer's prices, if any).
      await expect(page.getByRole("button", { name: /^Pay/ })).toBeEnabled();
      await page.keyboard.press("F12");
      await expect(page.getByRole("radiogroup", { name: "Payment method" })).toBeVisible();
      const amount = page.locator("#pos-pay-amount");
      if (bill.tender === "split") {
        await page.getByRole("radio", { name: /bKash/ }).click();
        await amount.fill("50");
        await page.locator("#pos-pay-reference").fill(`EXB${index}X${stamp % 1000}`);
        await page.getByRole("button", { name: "Add payment" }).click();
        await page.getByRole("radio", { name: /^Cash/ }).click();
        await page.getByRole("button", { name: /^Exact/ }).click();
      } else if (bill.tender === "card" || bill.tender === "credit") {
        await page
          .getByRole("radio", { name: bill.tender === "card" ? /^Card/ : /Credit/ })
          .click();
        await page.getByRole("button", { name: /^Fill/ }).click();
        if (bill.tender === "card") await page.locator("#pos-pay-reference").fill(`AP${index}`);
        await page.getByRole("button", { name: "Add payment" }).click();
      } else {
        await page.getByRole("button", { name: /^Exact/ }).click();
      }
      const invoiceNo = await completeSale(page);
      const [sale] = await api.get<{ totals: { totalPaisa: number; vatPaisa: number } }[]>(
        `/sales?q=${encodeURIComponent(invoiceNo)}&pageSize=1`,
      );
      if (!sale || sale.totals.totalPaisa !== want.total || sale.totals.vatPaisa !== want.vat)
        mismatches.push(
          `${invoiceNo} (#${index}): total ${sale?.totals.totalPaisa} vs ${want.total}, VAT ${sale?.totals.vatPaisa} vs ${want.vat}`,
        );
      totals.sales += want.total;
      totals.vat += want.vat;
      totals.cash += want.cash;
      totals.bkash += want.bkash;
      totals.card += want.card;
      totals.credit += want.credit;

      if (bill.returnsTea) {
        // One tea back for cash (docs/07 §9: the line's net per unit, no discount on tea).
        await page.keyboard.press("F9");
        await page.getByLabel("Invoice number").fill(invoiceNo);
        await page.getByRole("button", { name: "Find" }).click();
        await page.getByLabel(`Quantity of ${variant.tea.name} coming back`).fill("1");
        await page.getByLabel("Reason").fill("Exit check return");
        await page.getByRole("button", { name: "Take back and refund" }).click();
        await expect(page.getByText("Hand over the cash from the drawer.")).toBeVisible();
        await page.getByRole("button", { name: "Done" }).click();
        totals.refunds += ITEMS.tea.pricePaisa;
        sold.tea = (sold.tea ?? 0) - 1000;
        returnsCount += 1;
      }
    }

    // Bills: each total and VAT as calculated by hand.
    expect(mismatches).toEqual([]);

    // The Z report before closing (X): sales, VAT, payments, refunds and the drawer.
    const float = 100_000; // two ৳500 notes counted when the shift opened
    const x = await api.get<{
      sales: { count: number; totalPaisa: number; vatPaisa: number; creditPaisa: number };
      returns: { count: number; refundPaisa: number };
      payments: { method: string; amountPaisa: number }[];
      cash: { expectedPaisa: number };
    }>(`/shifts/${shift.id}/x-report`);
    const paid = (method: string) =>
      x.payments.find((entry) => entry.method === method)?.amountPaisa ?? 0;
    expect({
      bills: x.sales.count,
      total: x.sales.totalPaisa,
      vat: x.sales.vatPaisa,
      credit: x.sales.creditPaisa,
      bkash: paid("bkash"),
      card: paid("card"),
      returns: x.returns.count,
      refunds: x.returns.refundPaisa,
      expectedCash: x.cash.expectedPaisa,
    }).toEqual({
      bills: BILLS,
      total: totals.sales,
      vat: totals.vat,
      credit: totals.credit,
      bkash: totals.bkash,
      card: totals.card,
      returns: returnsCount,
      refunds: totals.refunds,
      expectedCash: float + totals.cash - totals.refunds,
    });

    // Stock of every item, and the credit customer's balance.
    for (const [key, entry] of Object.entries(variant)) {
      const now = (await api.get<{ onHandMilli: number }>(`/stock/variants/${entry.id}`))
        .onHandMilli;
      expect(now, `stock of ${key}`).toBe((stockBefore[key] ?? 0) - (sold[key] ?? 0));
    }
    const account = await api.get<{ balancePaisa: number }>(`/credit-accounts/${customer.id}`);
    expect(account.balancePaisa).toBe(totals.credit);

    // Close with the drawer counted exactly: the Z report shows no difference.
    const counted = float + totals.cash - totals.refunds;
    await page.getByRole("button", { name: "Close shift" }).click();
    let rest = counted / 100;
    for (const note of [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1]) {
      const count = Math.floor(rest / note);
      rest -= count * note;
      if (count > 0)
        await page
          .getByLabel(`Number of ৳${note.toLocaleString("en-US")}`, { exact: true })
          .fill(String(count));
    }
    await page.getByRole("button", { name: /Close with/ }).click();
    await expect(page.getByText(/Z report/)).toBeVisible();
    await expect(page.getByText("Over / short").locator("..")).toContainText("৳0.00");
    await page.getByRole("button", { name: "Done" }).click();
    test.info().annotations.push({
      type: "exit-check",
      description: `${BILLS} bills, ${returnsCount} returns: sales ${totals.sales}, VAT ${totals.vat}, cash ${totals.cash}, credit ${totals.credit} paisa — all matched`,
    });
  } finally {
    if (!business.vatRegistered) await api.patch("/business", { vatRegistered: false, bin: null });
  }
});

test("scan-to-line stays under 100 ms with 20,000 SKUs loaded", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  await signIn(page);
  const codes: string[] = [];
  await page.route("**/api/v1/pos/catalog", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      data: { items: Record<string, unknown>[]; version: string };
    };
    const items = body.data.items;
    const template = items.find(
      (item) => (item.barcodes as unknown[]).length > 0 && item.status === "active",
    );
    if (!template) throw new Error("No sellable item with a barcode to copy");
    for (let index = 0; items.length < 20_000; index += 1) {
      const code = `29${String(index).padStart(10, "0")}`;
      codes.push(code);
      items.push({
        ...template,
        variantId: `00000000-0000-7000-8000-${String(index).padStart(12, "0")}`,
        sku: `PERF${index}`,
        name: `Load item ${index}`,
        barcodes: [{ code, packQtyMilli: 1000, packId: null }],
        scaleCode: null,
        saleBlockedReason: null,
      });
    }
    body.data.version = "load-20000";
    await route.fulfill({ response, json: body });
  });
  await openCounter(page);
  const lines = page.getByRole("listbox", { name: "Bill lines" }).getByRole("option");
  const times: number[] = [];
  for (let index = 0; index < 50; index += 1) {
    const started = Date.now();
    await scanLine(page, codes[index] ?? "");
    await lines.nth(index).waitFor();
    times.push(Date.now() - started);
  }
  const average = times.reduce((sum, value) => sum + value, 0) / times.length;
  test.info().annotations.push({
    type: "scan-to-line",
    description: `average ${Math.round(average)} ms, slowest ${Math.max(...times)} ms over 50 scans (test harness included)`,
  });
  expect(average).toBeLessThan(100);
  // Leave the counter clean.
  await page.getByRole("button", { name: "Void bill" }).click();
  await page.getByLabel("Other reason").fill("Load test");
  await page.getByRole("dialog").getByRole("button", { name: "Void", exact: true }).click();
  await expect(lines).toHaveCount(0);
});
