import { expect, test } from "@playwright/test";
import type { EslFeedDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.23 on 7.16 part 3a (CAT-17, INT-06, D-186): the owner adds a fixture, places a stocked
 * item on its top shelf (a taken place is refused), saves the layout with a reason, and sees it
 * in the shelf report and on the item's stock card. Then shelf labels: off until the branch
 * turns them on, a refresh builds the item's label, and a label the ESL system could not show is
 * listed under "Label failed" with its error.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the fixture and labels are shared");
test.beforeEach(requirePassword);

const CODE_CHARS = 8;
const stampCode = () => Date.now().toString(36).toUpperCase().slice(-CODE_CHARS);

test("a fixture gets a layout that shows in the shelf report and on the stock card", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { name, variantId } = await productWithStock(page);
  const code = `E2E-${stampCode()}`;

  await page.goto("/inventory/planogram");
  await page.getByRole("button", { name: "New fixture" }).click({ timeout: FIRST_LOAD_MS });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add fixture" }).click();
  await expect(dialog.getByText("Give the fixture a name")).toBeVisible();
  await dialog.getByLabel("Code").fill(code);
  await dialog.getByLabel("Name").fill("E2E soap and detergent");
  await dialog.getByLabel("Aisle").fill("7");
  await dialog.getByLabel("Bays").fill("2");
  await dialog.getByLabel("Shelves in each bay").fill("3");
  await dialog.getByRole("button", { name: "Add fixture" }).click();

  // The new fixture's page: empty, then its layout.
  await expect(page.getByRole("heading", { name: `${code} · E2E soap and detergent` })).toBeVisible(
    {
      timeout: ROUND_TRIP_MS,
    },
  );
  await expect(page.getByText("Nothing on this fixture yet")).toBeVisible();
  await page.getByRole("button", { name: "Edit layout" }).first().click();
  const top = page.getByRole("region", { name: "Bay 1, shelf 3" });
  await top.getByRole("button", { name: "Place an item" }).click();
  const slot = page.getByRole("dialog");
  await slot.getByRole("button", { name: "Place item" }).click();
  await expect(slot.getByText("Choose the item")).toBeVisible();
  await slot.getByRole("combobox", { name: "Item" }).click();
  await page.getByPlaceholder("Search or scan a barcode…").fill(name);
  await page.getByRole("option").filter({ hasText: name }).first().click();
  await slot.getByLabel("Facings").fill("2");
  await slot.getByLabel("Deep").fill("3");
  await slot.getByRole("button", { name: "Place item" }).click();
  await expect(slot).toBeHidden();
  await expect(page.getByText("Editing the layout: 1 added")).toBeVisible();

  // A second item in the same place is refused.
  await top.getByRole("button", { name: "Place an item" }).click();
  await slot.getByLabel("Position").fill("1");
  await slot.getByRole("combobox", { name: "Item" }).click();
  await page.getByPlaceholder("Search or scan a barcode…").fill(name);
  await page.getByRole("option").filter({ hasText: name }).first().click();
  await slot.getByRole("button", { name: "Place item" }).click();
  await expect(slot.getByText("Another item is in this position")).toBeVisible();
  await slot.getByRole("button", { name: "Cancel" }).click();

  await page.getByLabel("Why (for the audit log)").fill("E2E first layout");
  await page.getByRole("button", { name: "Save layout" }).click();
  await expect(page.getByText(`${code} layout saved`)).toBeVisible({ timeout: ROUND_TRIP_MS });
  // 20 on hand, a row of 2 facings to fill below, 2 × 3 the shelf holds: more than it takes.
  const placed = top.getByRole("listitem").filter({ hasText: name });
  await expect(placed).toContainText("2 × 3 × 1");
  await expect(placed).toContainText("More than the shelf holds", { timeout: ROUND_TRIP_MS });

  // The shelf report, filtered to the fixture.
  await page.goto(`/inventory/planogram/report?fixture=${await fixtureIdOf(page, code)}`);
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText(code, { timeout: FIRST_LOAD_MS });
  await expect(row).toContainText("Keep the extra in the back room");

  // Where is it: the stock card.
  await page.goto(`/inventory/stock/${variantId}`);
  const places = page.getByRole("list", { name: "Shelf places" });
  await expect(places).toContainText(code, { timeout: FIRST_LOAD_MS });
  await expect(places).toContainText("Aisle 7 · Bay 1, shelf 3, position 1");
});

/** The fixture's id, read through the API (the report filter takes it). */
async function fixtureIdOf(page: import("@playwright/test").Page, code: string) {
  const id = await page.evaluate(async (fixtureCode) => {
    const response = await fetch(`/api/v1/planogram/fixtures?q=${fixtureCode}&status=all`, {
      headers: { "X-Client": "web" },
    });
    const body = (await response.json()) as { data: { id: string; code: string }[] };
    return body.data.find((fixture) => fixture.code === fixtureCode)?.id ?? "";
  }, code);
  if (!id) throw new Error(`Fixture ${code} not found`);
  return id;
}

test("shelf labels: off until switched on, refreshed, and a failed label is listed", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/display.eslEnabled", { value: false, branchId });
  try {
    await page.goto("/inventory/shelf-labels");
    await expect(page.getByRole("heading", { name: /^Shelf labels are off at / })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(page.getByRole("link", { name: "Open the operating rules" })).toBeVisible();

    await api.put("/settings/display.eslEnabled", { value: true, branchId });
    await page.reload();
    await page.getByRole("button", { name: "Refresh labels" }).click({ timeout: FIRST_LOAD_MS });
    // "12 labels to send: …" or, when another run built them, that all are up to date.
    // https://regex101.com/?regex=labels%3F%20to%20send%7Calready%20up%20to%20date&testString=12%20labels%20to%20send%3A%203%20new
    await expect(page.getByText(/labels? to send|already up to date/)).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });

    // The ESL system cannot show this item's label.
    let after = 0;
    let seq: number | null = null;
    for (;;) {
      const feed = await api.get<EslFeedDto>(
        `/esl/feed?branchId=${branchId}&after=${after}&limit=1000`,
      );
      const mine = feed.changes.filter((change) => change.variantId === variantId).pop();
      if (mine) seq = mine.seq;
      if (!feed.hasMore) break;
      after = feed.nextAfter;
    }
    if (seq === null) throw new Error("The item has no label change");
    await api.post("/esl/ack", { branchId, failed: [{ seq, error: "E2E label offline" }] });

    // The notification's link: the failed labels.
    await page.goto("/inventory/shelf-labels?status=failed");
    const failed = page.getByRole("row").filter({ hasText: name });
    await expect(failed).toContainText("Label failed", { timeout: FIRST_LOAD_MS });
    await expect(failed).toContainText("E2E label offline");
  } finally {
    await api.put("/settings/display.eslEnabled", { value: false, branchId });
  }
});
