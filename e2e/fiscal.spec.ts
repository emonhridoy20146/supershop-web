import { expect, test, type Page } from "@playwright/test";
import { password, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * INT-09, VAT-18/19 (D-187): fiscal devices sign every sale and return. A simulator registered
 * in the back office signs at once and the code shows on the sale and the return; a bridge
 * device (EFD) that keeps failing leaves the receipt failed until it is retried and signed.
 */

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const SOAP_PRICE_PAISA = 6000;
const ONE_UNIT = 1000;
const OPENING_FLOAT_PAISA = 100_000;
const MAX_ATTEMPTS = 7;

interface DeviceRow {
  id: string;
  status: string;
  terminal: { id: string } | null;
  branch: { id: string };
}

type Api = Awaited<ReturnType<typeof productWithStock>>["api"];

/** Retires the branch-wide device, if any, so the test can register its own. */
async function freeTheBranch(api: Api, branchId: string) {
  const devices = await api.get<DeviceRow[]>(
    `/fiscal/devices?branchId=${branchId}&status=active&pageSize=100`,
  );
  for (const device of devices.filter((row) => row.terminal === null)) {
    await api.patch(`/fiscal/devices/${device.id}`, {
      status: "retired",
      reason: "E2E: make room for the test device",
    });
  }
}

async function sell(api: Api, branchId: string, variantId: string) {
  const open = await api.get<{ id: string } | null>("/shifts/current");
  if (!open) {
    const terminals = await api.get<{ id: string; branch: { id: string } }[]>("/terminals");
    await api.post("/shifts", {
      id: uuidv7(),
      terminalId: terminals.find((row) => row.branch.id === branchId)?.id,
      openingFloatPaisa: OPENING_FLOAT_PAISA,
    });
  }
  return api.post<{ id: string; invoiceNo: string; lines: { id: string }[] }>("/sales", {
    id: uuidv7(),
    lines: [{ id: uuidv7(), variantId, qtyMilli: ONE_UNIT }],
    payments: [{ method: "cash", amountPaisa: SOAP_PRICE_PAISA }],
    expectedTotalPaisa: SOAP_PRICE_PAISA,
  });
}

async function openDetails(page: Page, saleId: string) {
  await page.goto(`/sales/${saleId}?tab=details`);
  return page.getByRole("tabpanel");
}

test.beforeEach(() => requirePassword());

test("a simulator signs sales and returns; its code shows on both", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const { api, branchId, variantId } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  await freeTheBranch(api, branchId);
  const stamp = Date.now();

  // Register the simulator in the back office.
  await page.goto("/vat/fiscal/devices");
  await expect(page.getByRole("heading", { name: "Fiscal devices" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Register device" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Register a fiscal device" });
  await dialog.getByRole("button", { name: "Register device" }).click();
  await expect(dialog.getByText("Choose the kind of device")).toBeVisible();
  await dialog.locator("#device-mode").click();
  await page.getByRole("option", { name: "Simulator (training only)" }).click();
  await expect(dialog.getByText("Training only", { exact: true })).toBeVisible();
  await dialog.locator("#device-name").fill(`E2E simulator ${stamp}`);
  await dialog.locator("#device-serial").fill(`SIM${stamp}`);
  await dialog.getByRole("button", { name: "Register device" }).click();
  // https://regex101.com/?regex=%2Fvat%2Ffiscal%2Fdevices%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fvat%2Ffiscal%2Fdevices%2F019a0000-0000-7000-8000-000000000001
  // "/vat/fiscal/devices/019a…0001" matches; "/vat/fiscal/devices" does not.
  await expect(page).toHaveURL(/\/vat\/fiscal\/devices\/[0-9a-f-]{36}$/, {
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByRole("heading", { name: `E2E simulator ${stamp}` })).toBeVisible();
  await expect(page.getByText("Training simulator", { exact: true })).toBeVisible();
  const deviceId = new URL(page.url()).pathname.split("/").pop() ?? "";

  // A sale is signed in its own transaction.
  const sale = await sell(api, branchId, variantId);
  const details = await openDetails(page, sale.id);
  const approval = details.getByRole("link", {
    name: /^Fiscal approval .*, open the fiscal receipt$/,
  });
  await expect(approval).toBeVisible({ timeout: FIRST_LOAD_MS });
  const code = (await approval.locator(".font-mono").textContent())?.trim() ?? "";
  expect(code.length).toBeGreaterThan(0);

  // The printed receipt carries the code.
  await page.goto(`/sales/${sale.id}?tab=receipt`);
  await expect(page.getByText(`Fiscal code ${code}`)).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.goto(`/sales/${sale.id}?tab=details`);

  // The receipt list finds it by number; its page shows the signed document.
  await approval.click();
  await expect(page).toHaveURL(/\/vat\/fiscal\/receipts\?/);
  const list = page.getByRole("table", { name: "Fiscal receipts" });
  await expect(list.getByRole("row", { name: new RegExp(sale.invoiceNo) })).toContainText(code, {
    timeout: ROUND_TRIP_MS,
  });
  await list
    .getByRole("row", { name: new RegExp(sale.invoiceNo) })
    .getByText("Fiscalised")
    .click();
  await expect(page.getByRole("heading", { name: `Sale ${sale.invoiceNo}` })).toBeVisible();
  await expect(page.getByText(code).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry now" })).toHaveCount(0);

  // A return of it is signed too, and its page carries the code.
  const back = await api.post<{ id: string; number: string }>(`/sales/${sale.id}/returns`, {
    id: uuidv7(),
    lines: [{ saleItemId: sale.lines[0]?.id, qtyMilli: ONE_UNIT, restock: true }],
    reason: "E2E: changed mind",
  });
  await page.goto(`/sales/returns/${back.id}`);
  await expect(page.getByText(/Fiscal approval/)).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("Fiscal receipt pending")).toHaveCount(0);

  // A voided sale gets a signed cancellation; its page shows that code too.
  const pin = "730541";
  await api.post("/auth/pin", { currentPassword: password, pin });
  const me = await api.get<{ user: { name: string } }>("/auth/me");
  const voided = await sell(api, branchId, variantId);
  await page.goto(`/sales/${voided.id}`);
  await page.getByRole("button", { name: "More actions" }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("menuitem", { name: "Void sale" }).click();
  const voidDialog = page.getByRole("dialog");
  await voidDialog.getByRole("combobox", { name: "Approved by" }).click();
  await page.getByRole("option", { name: me.user.name, exact: true }).click();
  await voidDialog.getByLabel("Manager PIN").fill(pin);
  await voidDialog.getByLabel("Reason").fill("E2E: wrong item");
  await voidDialog.getByRole("button", { name: "Void the sale" }).click();
  await expect(page.getByText("Voided", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const voidDetails = await openDetails(page, voided.id);
  await expect(
    voidDetails.getByRole("link", { name: /^Fiscal approval .*, open the fiscal receipt$/ }),
  ).toHaveCount(2, { timeout: FIRST_LOAD_MS });

  // Retire it from its page.
  await page.goto(`/vat/fiscal/devices/${deviceId}`);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Retire" }).click();
  const confirm = page.getByRole("dialog", { name: /^Retire / });
  await confirm.locator("#confirm-reason").fill("E2E: done");
  await confirm.getByRole("button", { name: "Retire device" }).click();
  await expect(page.getByText("Retired", { exact: true })).toBeVisible({ timeout: ROUND_TRIP_MS });
});

test("a failed fiscal receipt is retried and then signed", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const { api, branchId, variantId } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  await freeTheBranch(api, branchId);
  const stamp = Date.now();
  const device = await api.post<{ id: string }>("/fiscal/devices", {
    id: uuidv7(),
    branchId,
    mode: "efd",
    name: `E2E EFD ${stamp}`,
    serialNo: `EFD${stamp}`,
  });
  try {
    const sale = await sell(api, branchId, variantId);
    const [receipt] = await api.get<{ id: string; status: string }[]>(
      `/fiscal/receipts?docType=sale&q=${sale.invoiceNo}`,
    );
    if (!receipt) throw new Error("No fiscal receipt for the sale");
    expect(receipt.status).toBe("queued");

    // While queued, the sale says so.
    let details = await openDetails(page, sale.id);
    await expect(details.getByText("Fiscal receipt pending")).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });

    // The bridge fails until the receipt gives up.
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      await api.post(`/fiscal/receipts/${receipt.id}/result`, {
        outcome: "failed",
        error: "Paper out",
      });
    }
    await page.goto(`/vat/fiscal/receipts?status=failed&q=${sale.invoiceNo}`);
    await expect(
      page.getByRole("button", { name: /Failed — needs attention/, pressed: true }),
    ).toBeVisible({ timeout: FIRST_LOAD_MS });
    await page
      .getByRole("table", { name: "Fiscal receipts" })
      .getByRole("row", { name: new RegExp(sale.invoiceNo) })
      .getByText("Failed — needs attention")
      .click();
    await expect(page.getByText("The device could not sign this document")).toBeVisible();
    await expect(page.getByText(/Paper out/).first()).toBeVisible();

    // Retry: back in the queue.
    await page.getByRole("button", { name: "Retry now" }).click();
    const confirm = page.getByRole("dialog", { name: /^Retry / });
    await confirm.locator("#confirm-reason").fill("E2E: paper loaded");
    await confirm.getByRole("button", { name: "Retry now" }).click();
    await expect(page.getByText("Waiting for the device").first()).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });

    // The bridge signs it; the page and the sale show the code.
    const detail = await api.get<{ payloadHash: string }>(`/fiscal/receipts/${receipt.id}`);
    const code = `E2E-${stamp}`;
    await api.post(`/fiscal/receipts/${receipt.id}/result`, {
      outcome: "signed",
      payloadHash: detail.payloadHash,
      approvalCode: code,
      deviceRef: `EFD${stamp}`,
      signedPayload: "signature",
      signedAt: new Date().toISOString(),
    });
    await page.reload();
    await expect(page.getByText(code)).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(page.getByLabel("Signature returned by the device")).toHaveText("signature");
    details = await openDetails(page, sale.id);
    await expect(details.getByText(code)).toBeVisible({ timeout: ROUND_TRIP_MS });
  } finally {
    await api.patch(`/fiscal/devices/${device.id}`, {
      status: "retired",
      reason: "E2E: done",
    });
  }
});
