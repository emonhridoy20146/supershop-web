import { expect, test, type Page } from "@playwright/test";
import { apiOf, openCounter, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.5 web (CAT-15, WMS-11, POS-24, WMS-10): a serial-tracked phone is received with one
 * serial per piece, sold at the counter by its IMEI, printed on a warranty slip, returned by
 * serial and back in stock; then a cycle-count plan opens counts with a bin sheet.
 */
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more)).toBeVisible();
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

test("receive, sell, slip and return a serial-tracked phone; plan a cycle count", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  const [supplier] = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  const stamp = Date.now().toString(36).toUpperCase();
  const name = `E2E phone ${stamp}`;
  const variantId = uuidv7();
  const product = await api.post<{ variants: { barcodes: { code: string }[] }[] }>("/products", {
    id: uuidv7(),
    name,
    categoryId: category?.id,
    baseUnitId: units.find((unit) => unit.code === "pc")?.id,
    saleType: "piece",
    vatRateBp: 0,
    trackSerial: true,
    warrantyMonths: 12,
    variants: [
      {
        id: variantId,
        name,
        pricePaisa: 1_500_000,
        mrpPaisa: 1_600_000,
        isDefault: true,
        barcodes: [{ generate: true, isPrimary: true }],
      },
    ],
  });
  const barcode = product.variants[0]?.barcodes[0]?.code ?? "";
  const receipt = await api.post<{ id: string }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier?.id,
    lines: [{ variantId, qtyMilli: 2_000, costPaisa: 1_200_000 }],
  });
  const [first, second] = [`IMEI${stamp}A1`, `IMEI${stamp}B2`];

  // CAT-15: posting asks for a serial per piece; two are scanned.
  await page.goto(`/purchasing/receipts/${receipt.id}`);
  await page.getByRole("button", { name: "Post receipt" }).click();
  const post = page.getByRole("dialog");
  const acknowledge = post.getByLabel(/I have checked these/);
  if (await acknowledge.isVisible()) await acknowledge.check();
  await post.getByRole("button", { name: "Post receipt" }).click();
  const serials = post.getByLabel(new RegExp(`Line 1: ${name}`));
  await expect(serials).toBeVisible();
  await serials.fill(`${first}\n`);
  await post.getByRole("button", { name: "Post receipt" }).click();
  await expect(post.getByText("Scan the serial of every piece first")).toBeVisible();
  await serials.fill(`${first}\n${second.toLowerCase()}\n`);
  await post.getByRole("button", { name: "Post receipt" }).click();
  await expect(page.getByText(/Receipt .* posted/)).toBeVisible();

  await page.goto("/inventory/serials");
  await page.getByPlaceholder("Serial, IMEI or product").fill(stamp);
  await expect(page.getByRole("row").filter({ hasText: second })).toContainText("In stock");

  // POS-24: the counter asks for the IMEI; the bill shows it.
  const scan = await openCounter(page);
  await scan.fill(barcode);
  await scan.press("Enter");
  const prompt = page.getByRole("dialog", { name: "Serial / IMEI" });
  await prompt.getByLabel("Serial or IMEI").fill(first);
  await prompt.getByLabel("Serial or IMEI").press("Enter");
  await expect(prompt.getByText(first)).toBeVisible();
  await prompt.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("listbox", { name: "Bill lines" })).toContainText(`S/N ${first}`);
  await page.keyboard.press("F12");
  await page.getByRole("button", { name: /^Exact/ }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(/Sale .* complete/)).toBeVisible();

  const [sold] = await api.get<{ id: string; status: string; sale: { id: string } | null }[]>(
    `/serials?q=${first}`,
  );
  expect(sold?.status).toBe("sold");
  const saleId = sold?.sale?.id ?? "";

  // The warranty slip prints from the sale.
  await page.goto(`/sales/${saleId}`);
  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await headerAction(page, "Print warranty slip");
  await expect(page.locator("[data-print-root]").last()).toContainText(first);

  // Returned by serial, the phone is back in stock.
  await page.goto(`/sales/${saleId}/return`);
  await page.getByRole("checkbox", { name: first }).check();
  await page.getByLabel("Reason").fill("E2E: changed mind");
  await page.getByRole("button", { name: "Take back and refund" }).click();
  await expect(page.getByText(/Return .* recorded/)).toBeVisible();
  const [back] = await api.get<{ status: string }[]>(`/serials?q=${first}`);
  expect(back?.status).toBe("in_stock");

  // WMS-10: class plans save, and counting now opens counts with a bin sheet.
  await page.goto("/warehouse/count-plans");
  const days = page.getByLabel("Count every (days)").first();
  await days.fill((await days.inputValue()) === "7" ? "8" : "7");
  await page.getByRole("button", { name: "Save plans" }).click();
  await expect(page.getByText("Count plans saved")).toBeVisible();
  await page.getByRole("button", { name: "Count now" }).first().click();
  const run = page.getByRole("dialog");
  await run.getByRole("button", { name: "Open the counts" }).click();
  await expect(run.getByRole("status")).toBeVisible();
  const sheet = run.getByRole("link", { name: "Bin sheet" }).first();
  if (await sheet.isVisible()) {
    await sheet.click();
    await expect(page.getByRole("heading", { name: /Bin count sheet/ })).toBeVisible();
  }
});
