import { expect, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * INV-06 on a phone: a stock-taker scans shelf items into a cycle count, corrects a figure by
 * hand, sends the sheet to review, and the manager posts it. Runs on both projects; the phone
 * project is the one the shop floor uses.
 */
test.beforeAll(requirePassword);

test("cycle count: scan, correct, review and post", async ({ page }) => {
  await signIn(page);
  const { api, barcode, variantId, name } = await productWithStock(page);
  // One open sheet per location: close what an earlier, interrupted run left behind.
  for (const status of ["open", "review"]) {
    const open = await api.get<{ id: string }[]>(`/stock-counts?status=${status}&pageSize=50`);
    for (const stale of open)
      await api
        .post(`/stock-counts/${stale.id}/cancel`, { reason: "Left over by an e2e run" })
        .catch(() => undefined);
  }
  const count = await api.post<{ id: string; number: string }>("/stock-counts", {
    id: uuidv7(),
    type: "cycle",
    variantIds: [variantId],
    notes: "End-to-end test",
  });

  await page.goto(`/inventory/counts/${count.id}`);
  await expect(page.getByRole("heading", { name: count.number })).toBeVisible();
  const barcodeBox = page.getByLabel("Barcode");
  for (let scan = 0; scan < 3; scan += 1) {
    await barcodeBox.fill(barcode);
    await barcodeBox.press("Enter");
    await expect(page.getByRole("region", { name: "Scan to count" })).toContainText(
      new RegExp(`Counted so far\\s*${scan + 1}\\s*pc`),
    );
  }
  await expect(page.getByRole("region", { name: "Scan to count" })).toContainText(name);

  // The shelf actually holds 18: the counter types it over the scanned figure.
  const lines = page.getByRole("list", { name: "Count lines" });
  const found = lines.getByRole("textbox", { name: /^Found of / });
  await found.fill("18");
  await found.press("Enter");
  await expect(lines).toContainText(/[−-]2\b/);

  await page.getByRole("button", { name: "Send to review" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send to review" }).click();
  await expect(page.getByText("In review").first()).toBeVisible();
  await page.getByRole("button", { name: "Post count" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Post count" }).click();
  await expect(page.getByText("Posted").first()).toBeVisible();

  const stock = await api.get<{ onHandMilli: number }>(`/stock/variants/${variantId}`);
  expect(stock.onHandMilli).toBe(18_000);
});
