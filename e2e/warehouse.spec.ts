import { expect, test, type Page } from "@playwright/test";
import { apiOf, productWithStock, requirePassword, signIn } from "./helpers";

/**
 * Task 6.18/6.19 on API 6.3 (WMS-02, 03, 09): lay out a zone of bins, receive goods into the
 * location, put part of them away from the back office, quarantine part at the quality check and
 * release it, then shelve the rest on the handheld by scanning.
 */

test.skip(({ isMobile }) => isMobile, "Runs once; the handheld part sets its own phone size");

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, field: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option }).first().click();
}

/** The put-away list's row for the product, waiting with this quantity. */
function taskRow(page: Page, name: string, qty: string) {
  return page.getByRole("row").filter({ hasText: name }).filter({ hasText: qty });
}

test("bins, put-away, quality check and quarantine, then the handheld", async ({ page }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  let branch: string | null = null;
  const setup = apiOf(page, () => branch);
  const me = await setup.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  const locations = await setup.get<{ id: string; name: string; type: string }[]>(
    `/locations?branchId=${branch}`,
  );
  const backroom = locations.find((location) => location.type === "backroom");
  if (!backroom) throw new Error("The first branch has no backroom");
  const zone = `E${Date.now().toString(36).slice(-5).toUpperCase()}`;
  const first = `${zone}-01-01-1`;
  const second = `${zone}-01-01-2`;

  // WMS-02: two bins from the layout generator, previewed before they are made.
  await page.goto("/warehouse/bins");
  // The header's actions appear once the session has loaded.
  await expect(
    page
      .getByRole("button", { name: "Print labels" })
      .or(page.getByRole("button", { name: "More actions" })),
  ).toBeVisible({ timeout: 60_000 });
  await headerAction(page, "Lay out a zone");
  const layout = page.getByRole("dialog");
  await choose(page, "Location", new RegExp(backroom.name));
  await layout.getByRole("textbox", { name: "Zone", exact: true }).fill(zone);
  await layout.getByLabel("Aisles to").fill("1");
  await layout.getByLabel("Racks to").fill("1");
  await layout.getByLabel("Shelves to").fill("2");
  await expect(layout.getByRole("status")).toHaveText(`2 bins: ${first} … ${second}`);
  await layout.getByRole("button", { name: "Make the bins" }).click();
  await expect(page.getByText("2 bins made")).toBeVisible();

  // The list narrowed to the new zone: labels for its two bins, then the CSV export.
  await page.getByRole("searchbox", { name: "Bin code" }).fill(zone);
  await expect(page.getByRole("row").filter({ hasText: second })).toBeVisible();
  await headerAction(page, "Print labels");
  const print = page.getByRole("dialog");
  await print.getByRole("button", { name: "Prepare labels" }).click();
  await expect(print.getByRole("status")).toHaveText("2 labels ready.");
  await print.getByRole("button", { name: "Close" }).first().click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await download).suggestedFilename()).toBe("bins.csv");
  await expect(page.getByText("Exported 2 rows")).toBeVisible();

  // A receipt into the binned location makes a put-away task for its 10 units.
  const { name, receiptId, variantId } = await productWithStock(page, {
    locationId: backroom.id,
    qtyMilli: 10_000,
  });
  const api = apiOf(page, () => branch);

  // WMS-03: put 4 away into the second bin; 6 stay waiting as a new task.
  await page.goto("/warehouse/putaway");
  await page.getByPlaceholder("Product or SKU").fill(name);
  // The product cell: the "From" cell links to the goods receipt.
  await taskRow(page, name, "10 pc").getByRole("cell").first().click();
  const task = page.getByRole("dialog");
  await task.getByRole("combobox", { name: "Bin" }).click();
  await page.getByPlaceholder(/Search or scan/).fill(second);
  await page.getByRole("option", { name: new RegExp(second) }).click();
  await task.getByLabel("How much").fill("4");
  await expect(task.getByText(/6 pc stay at the dock as a new task/)).toBeVisible();
  await task.getByRole("button", { name: "Put away" }).click();
  await expect(page.getByText(`Put away into ${second}`)).toBeVisible();
  await expect(taskRow(page, name, "6 pc")).toBeVisible();

  // WMS-09: 2 units quarantined at the quality check (a reason is required) …
  await page.goto(`/warehouse/quality/receipts/${receiptId}`);
  await page.getByRole("button", { name: /Record check for line 1/ }).click();
  const check = page.getByRole("dialog");
  await choose(page, "Result", "Quarantine");
  await check.getByLabel("How much").fill("2");
  await check.getByRole("button", { name: "Record" }).click();
  await expect(check.getByText("Say what is wrong with the goods")).toBeVisible();
  await check.getByLabel("Why").fill("E2E: two packs damp");
  await check.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Check recorded")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "E2E: two packs damp" })).toContainText(
    "In quarantine",
  );
  // … which leave the backroom, so the waiting put-away shrinks from 6 to 4.
  const open = await api.get<{ qtyMilli: number }[]>(
    `/putaway-tasks?status=open&variantId=${variantId}`,
  );
  expect(open.map((entry) => entry.qtyMilli)).toEqual([4_000]);

  // Released to stock, they come back and wait for their own put-away.
  await page.goto("/warehouse/quality?openQuarantine=true");
  await page.getByRole("row").filter({ hasText: name }).click();
  const release = page.getByRole("dialog");
  await choose(page, "Release to", /^Stock/);
  await release.getByLabel("What was found").fill("E2E: dry, fine to sell");
  await release.getByRole("button", { name: "Release" }).click();
  await expect(page.getByText("Released to stock").first()).toBeVisible();
  await page.goto("/warehouse/putaway");
  await page.getByPlaceholder("Product or SKU").fill(name);
  await expect(
    taskRow(page, name, "2 pc").filter({ hasText: "Released from quarantine" }),
  ).toBeVisible();

  // 6.19: on the handheld, a wedge scanner types the SKU and Enter, then the bin label.
  const [waiting] = await api.get<{ qtyMilli: number; variant: { sku: string } }[]>(
    `/putaway-tasks?status=open&variantId=${variantId}&sort=createdAt`,
  );
  if (!waiting) throw new Error("No open put-away task");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/m/putaway");
  await page.locator("#scan-product").pressSequentially(waiting.variant.sku, { delay: 5 });
  await page.keyboard.press("Enter");
  await expect(page.getByText("2 tasks for this product.")).toBeVisible();
  await page.getByRole("button", { name: new RegExp(`${name}.*4 pc`) }).click();
  await page.locator("#scan-bin").pressSequentially(`${zone}-99`, { delay: 5 });
  await page.keyboard.press("Enter");
  await expect(page.getByText(`No bin ${zone}-99 in ${backroom.name}.`)).toBeVisible();
  await page.locator("#scan-bin").pressSequentially(first.toLowerCase(), { delay: 5 });
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: `Put 4 into ${first}` }).click();
  await expect(page.getByText(`Put 4 pc into ${first}`)).toBeVisible();

  // Both bins now hold the product: 4 in each.
  for (const code of [first, second]) {
    const [bin] = await api.get<{ id: string }[]>(`/bins?q=${code}`);
    if (!bin) throw new Error(`No bin ${code}`);
    const detail = await api.get<{ stock: { variant: { id: string }; qtyMilli: number }[] }>(
      `/bins/${bin.id}`,
    );
    expect(detail.stock.filter((line) => line.variant.id === variantId)).toEqual([
      expect.objectContaining({ qtyMilli: 4_000 }),
    ]);
  }
});
