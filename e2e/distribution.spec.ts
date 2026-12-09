import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.18/6.19 on API 6.4 (WMS-04…07): a store asks its warehouse for stock, the warehouse
 * approves it, picks it (a wrong product is refused), packs, ships it with a vehicle and a gate
 * pass, and the store counts it in short with one damaged — a discrepancy against the warehouse.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

type Branch = { id: string; code: string; name: string };

const DC_NAME = "E2E distribution centre";
const DC_CODE_RADIX = 36;
/** Three characters of the time after the "W": a branch code is 2 to 4 letters or digits. */
const DC_CODE_DIGITS = -3;

/** Switches off this spec's warehouses, so none is left among the signed-in user's branches. */
test.afterEach(async ({ page }) => {
  const owner = apiOf(page, () => null);
  const centres = await owner.get<Branch[]>(
    `/branches?q=${encodeURIComponent(DC_NAME)}&status=active&pageSize=100`,
  );
  await Promise.all(
    centres
      .filter((centre) => centre.name.startsWith(DC_NAME))
      .map((centre) =>
        owner.post(`/branches/${centre.id}/deactivate`, { reason: "End of the e2e test." }),
      ),
  );
});

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  // A closing dialog hides the page for a moment: wait for one of the two.
  await expect(button.or(more)).toBeVisible();
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, field: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option }).first().click();
}

/** Works in a branch: the shell remembers the last branch per user. */
async function workIn(page: Page, userId: string, branch: Branch) {
  await page.evaluate(
    ([key, id]) => window.localStorage.setItem(key, id),
    [`supershop.branch.${userId}`, branch.id],
  );
}

test("store request → warehouse approves, picks, ships → store receives short", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  let me = await owner.get<{ user: { id: string }; branches: Branch[] }>("/auth/me");
  const store = me.branches[0];
  if (!store) throw new Error("No branch");
  // A warehouse of this run's own, coded to sort after the stores ("W…") and switched off at the
  // end: every spec works in the first branch, which must stay a store with counters.
  const dcCode = `W${Date.now().toString(DC_CODE_RADIX).slice(DC_CODE_DIGITS).toUpperCase()}`;
  await owner.post("/branches", {
    id: uuidv7(),
    code: dcCode,
    name: `${DC_NAME} ${dcCode}`,
    type: "warehouse",
  });
  me = await owner.get("/auth/me");
  const dc = me.branches.find((branch) => branch.code === dcCode);
  if (!dc) throw new Error("No warehouse branch");
  const warehouse = dc;

  // Stock at the warehouse: a new product, 30 received.
  const atDc = apiOf(page, () => warehouse.id);
  const units = await atDc.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const [category] = await atDc.get<{ id: string }[]>("/categories?pageSize=1");
  const [supplier] = await atDc.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  const name = `E2E DC soap ${Date.now()}`;
  const variantId = uuidv7();
  const product = await atDc.post<{ variants: { sku: string }[] }>("/products", {
    id: uuidv7(),
    name,
    categoryId: category?.id,
    baseUnitId: units.find((unit) => unit.code === "pc")?.id,
    saleType: "piece",
    vatRateBp: 0,
    variants: [
      { id: variantId, name, pricePaisa: 6000, mrpPaisa: 6500, isDefault: true, barcodes: [] },
    ],
  });
  const sku = product.variants[0]?.sku ?? "";
  const receipt = await atDc.post<{ id: string }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier?.id,
    lines: [{ variantId, qtyMilli: 30_000, costPaisa: 4000 }],
  });
  await atDc.post(`/goods-receipts/${receipt.id}/post`, { acknowledgeWarnings: true });

  // WMS-04: the store drafts a request by hand and sends it.
  await workIn(page, me.user.id, store);
  await page.goto("/warehouse/replenishment/new");
  await choose(page, "From warehouse", new RegExp(warehouse.code));
  await page.getByRole("combobox", { name: "Products needed" }).click();
  await page.getByPlaceholder(/Search or scan/).fill(name);
  await page
    .getByRole("option", { name: new RegExp(name) })
    .first()
    .click();
  await page.getByLabel(`Quantity of ${sku}`).fill("10");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/warehouse\/replenishment\/[0-9a-f-]{36}$/, {
    timeout: 120_000,
  });
  const requestUrl = page.url();
  await page.getByRole("button", { name: "Send to the warehouse" }).click();
  await expect(page.getByText(/sent to the warehouse/)).toBeVisible();

  // The warehouse approves all 10; a transfer is made.
  await workIn(page, me.user.id, warehouse);
  await page.goto(requestUrl);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve 1 line" }).click();
  await expect(page.getByText(/Approved — transfer .* made/)).toBeVisible();

  // WMS-05: one pick list; a wrong product is refused, the right SKU picks the line.
  await page.goto("/warehouse/picking");
  await page.getByRole("button", { name: "Plan picking" }).first().click();
  const plan = page.getByRole("dialog");
  await plan.getByRole("checkbox").first().check();
  await plan.getByRole("button", { name: "Make the pick list" }).click();
  await expect(page).toHaveURL(/\/warehouse\/picking\/[0-9a-f-]{36}$/, {
    timeout: 120_000,
  });
  const pickUrl = page.url();
  await page.getByRole("button", { name: /^Pick line 1/ }).click();
  const pick = page.getByRole("dialog");
  await pick.getByLabel("Product barcode or SKU").fill("NOT-THIS-ONE");
  await pick.getByRole("button", { name: "Confirm pick" }).click();
  await expect(pick.getByText("Wrong product for this line")).toBeVisible();
  await pick.getByLabel("Product barcode or SKU").fill(sku);
  await pick.getByRole("button", { name: "Confirm pick" }).click();
  await expect(page.getByText("Line 1 picked")).toBeVisible();
  await page.getByRole("button", { name: "Complete picking" }).click();
  await page.getByRole("button", { name: "Mark packed" }).click();
  await expect(page.getByRole("button", { name: "Make the shipment" })).toBeVisible();

  // WMS-06: a vehicle, then the shipment leaves with a hired driver and a gate pass.
  const plate = `DHAKA METRO-TA ${Date.now().toString().slice(-6)}`;
  await page.goto("/warehouse/vehicles");
  await page.getByRole("button", { name: "Add vehicle" }).first().click();
  const vehicle = page.getByRole("dialog");
  await vehicle.getByLabel("Number plate").fill(plate);
  await choose(page, "Kind", "Covered van");
  await vehicle.getByRole("button", { name: "Add vehicle" }).click();
  await expect(page.getByText(`${plate} added`)).toBeVisible();
  await page.goto(pickUrl);
  await page.getByRole("button", { name: "Make the shipment" }).click();
  await expect(page).toHaveURL(/\/warehouse\/shipments\/[0-9a-f-]{36}$/, {
    timeout: 120_000,
  });
  const shipmentUrl = page.url();
  await page.getByRole("button", { name: "Dispatch" }).click();
  const dispatch = page.getByRole("dialog");
  await choose(page, "Vehicle", new RegExp(plate));
  await dispatch.getByLabel("Driver's name").fill("Karim Mia");
  await dispatch.getByLabel("Driver's mobile").fill("01712345678");
  await dispatch.getByRole("button", { name: "Dispatch" }).click();
  await expect(page.getByText(/Dispatched — gate pass/)).toBeVisible();
  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await expect(page.getByText(/Gate pass: GP-/)).toBeVisible();
  await headerAction(page, "Print gate pass");
  await expect(page.locator("[data-print-root]").last()).toContainText(plate);

  // WMS-07: the store counts 9 with 1 damaged; the shortfall is a discrepancy.
  await workIn(page, me.user.id, store);
  await page.goto(shipmentUrl);
  await page.getByRole("button", { name: "Receive" }).click();
  const receive = page.getByRole("dialog");
  await receive.getByLabel(`Arrived of ${sku}`).fill("9");
  await receive.getByLabel(`Damaged of ${sku}`).fill("1");
  await expect(receive.getByRole("status")).toContainText("1 line will be raised as a discrepancy");
  await receive.getByLabel(`Note on ${sku}`).fill("E2E: one carton short, one crushed");
  await receive.getByRole("button", { name: "Receive" }).click();
  await expect(page.getByText("Received with 1 discrepancy raised")).toBeVisible();
  await page.getByRole("tab", { name: /Discrepancies/ }).click();
  await expect(page.getByText(/short 1 pc, 1 pc damaged/)).toBeVisible();
  await page.goto(requestUrl);
  await expect(page.getByText("Received", { exact: true }).first()).toBeVisible();
});
