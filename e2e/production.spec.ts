import { expect, type Page, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E11 on the D-157 API (PRD-01, PRD-02): a bread recipe is written as a draft with two
 * ingredients (one with expected loss), put in use and costed. A production order for two
 * batches is started and completed with a rejected loaf; the bread goes into stock and its
 * labels print with the ingredients. Tomorrow is planned from the forecast and the planned order
 * is cancelled again. The recipe is revised, the new version replaces the old, and the variance
 * report shows the completed order. Both recipe versions end retired.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

async function pick(page: Page, trigger: string, name: string) {
  await page.locator(trigger).click();
  await page.getByPlaceholder(/^Search/).fill(name);
  await page
    .getByRole("option", { name: new RegExp(name) })
    .first()
    .click();
}

type ApiOf = Awaited<ReturnType<typeof productWithStock>>["api"];

/**
 * PRD-02 labels name the packer's address: the branch's, else the business's. The seed sets
 * neither, so the test gives its branch one when it has none.
 */
async function ensurePackerAddress(api: ApiOf) {
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  const [first] = me.branches;
  if (!first) throw new Error("The signed-in user has no branch");
  const branch = await api.get<{ address: string | null; updatedAt: string }>(
    `/branches/${first.id}`,
  );
  if (branch.address) return;
  await api.patch(`/branches/${first.id}`, {
    address: "12 Station Road, Sadar",
    ifUnmodifiedSince: branch.updatedAt,
  });
}

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

test("recipe → costing → production order → labels → plan → revision → variance", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const bread = await productWithStock(page, { qtyMilli: 1000 });
  const { api } = bread;
  await ensurePackerAddress(api);
  // Flour and sugar are weighed, bought in at ৳40 a kilo.
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const kg = units.find((unit) => unit.code === "kg");
  const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  const [supplier] = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  if (!kg || !category || !supplier) throw new Error("Seed data is missing");
  const weighed = async (label: string) => {
    const name = `E2E ${label} ${Date.now()}`;
    const variantId = uuidv7();
    await api.post("/products", {
      id: uuidv7(),
      name,
      categoryId: category.id,
      baseUnitId: kg.id,
      saleType: "weight",
      vatRateBp: 0,
      variants: [{ id: variantId, name, pricePaisa: 6000, mrpPaisa: null, isDefault: true }],
    });
    const receipt = await api.post<{ id: string }>("/goods-receipts", {
      id: uuidv7(),
      supplierId: supplier.id,
      lines: [{ variantId, qtyMilli: 50_000, costPaisa: 4000 }],
    });
    await api.post(`/goods-receipts/${receipt.id}/post`, { acknowledgeWarnings: true });
    return { name };
  };
  const flour = await weighed("flour");
  const sugar = await weighed("sugar");
  // The bread carries its BFSA registration so its labels can print.
  const [product] = await api.get<{ id: string }[]>(
    `/products?q=${encodeURIComponent(bread.name)}&pageSize=1`,
  );
  if (!product) throw new Error("No product");
  await api.patch(`/products/${product.id}`, {
    bfsaNo: "BFSA-E2E-0001",
    bfsaValidUntil: "2099-12-31",
  });
  // Earlier failed runs: their open orders are cancelled and their recipes retired first.
  const isLeftover = (recipe: { code: string }) => /^BRD-[0-9A-Z]{6,7}$/.test(recipe.code);
  const open = await api.get<{ id: string; recipe: { code: string } }[]>(
    "/production/orders?status=open&pageSize=100",
  );
  for (const order of open.filter((entry) => isLeftover(entry.recipe)))
    await api.post(`/production/orders/${order.id}/cancel`, { reason: "E2E leftover" });
  for (const status of ["draft", "active"]) {
    const recipes = await api.get<{ id: string; code: string; name: string }[]>(
      `/recipes?status=${status}&q=Bread&pageSize=100`,
    );
    for (const recipe of recipes.filter(
      (entry) => isLeftover(entry) && entry.name.startsWith("Bread "),
    ))
      await api.post(`/recipes/${recipe.id}/retire`, { reason: "E2E leftover" });
  }
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const code = `BRD-${stamp}`;

  // PRD-01: a draft recipe — 10 loaves a batch from 2 kg of flour (5 % loss) and 1 kg of sugar.
  await page.goto("/production/recipes/new");
  await page.locator("#recipe-code").fill(code);
  await pick(page, "#recipe-output", bread.name);
  await page.locator("#recipe-name").fill(`Bread ${stamp}`);
  await page.locator("#recipe-batch").fill("10");
  await page.locator("#recipe-shelf").fill("3");
  await pick(page, "#recipe-items", flour.name);
  await pick(page, "#recipe-items", sugar.name);
  const items = page.getByRole("list", { name: "Ingredients" });
  const flourRow = items.getByRole("listitem").filter({ hasText: flour.name });
  await flourRow.getByLabel(/^Quantity of/).fill("2");
  await flourRow.getByLabel(/^Loss % of/).fill("5");
  await flourRow.getByLabel(/^Note for/).fill("Sifted");
  await items
    .getByRole("listitem")
    .filter({ hasText: sugar.name })
    .getByLabel(/^Quantity of/)
    .fill("1");
  await page.getByRole("button", { name: "Create recipe" }).click();
  await expect(page).toHaveURL(/\/production\/recipes\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const v1Url = page.url();
  await expect(page.getByText("Draft", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("table", { name: "Ingredients for one batch" })).toContainText(
    "2.100 kg",
  );

  await page.getByRole("button", { name: "Put in use" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Put in use" }).click();
  await expect(page.getByText("In use", { exact: true }).first()).toBeVisible();

  // Costing at the branch's costs: (2.1 + 1) kg × ৳40 = ৳124 a batch, ৳12.40 a loaf.
  await page.getByRole("tab", { name: "Costing" }).click();
  const glance = page.getByRole("list", { name: "Costing at a glance" });
  await expect(glance).toContainText("৳124.00");
  await expect(glance).toContainText("৳12.40");

  // A production order for two batches.
  await page.getByRole("link", { name: "Make a batch" }).click();
  await expect(page).toHaveURL(/\/production\/orders\/new\?recipe=/);
  await expect(page.locator("#order-qty")).toHaveValue("10");
  await page.locator("#order-qty").fill("20");
  const needed = page.getByRole("list", { name: "Ingredients needed" });
  await expect(needed).toContainText("4.200 kg");
  await expect(needed).toContainText("2 kg");
  await page.getByRole("button", { name: "Plan the order" }).click();
  await expect(page).toHaveURL(/\/production\/orders\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText("Planned", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText("In production", { exact: true }).first()).toBeVisible();

  // 18 good loaves and 1 burnt one, ingredients as the recipe says, MRP ৳65.
  await page.getByRole("button", { name: "Record what was made" }).click();
  const complete = page.getByRole("dialog");
  await complete.locator("#complete-output").fill("18");
  await complete.locator("#complete-rejected").fill("1");
  await complete.locator("#complete-batch").fill(`B-${stamp}`);
  await complete.locator("#complete-mrp").fill("65");
  await complete.getByRole("button", { name: "Complete the order" }).click();
  await expect(complete).toBeHidden();
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "What was made" }).click();
  await expect(page.getByText(`B-${stamp}`)).toBeVisible();
  await expect(page.getByText("90%").first()).toBeVisible();

  // PRD-02: its labels, with the ingredients largest first.
  await page.getByRole("link", { name: "Print labels" }).click();
  await expect(page.getByText("Production labels")).toBeVisible();
  await expect(page.getByText(`Ingredients: ${flour.name}, ${sugar.name}`).first()).toBeVisible();
  await expect(page.getByText("MRP ৳65.00").first()).toBeVisible();

  // PRD-02: tomorrow's plan — one batch, then the planned order is cancelled again.
  await page.goto("/production/plan");
  const suggestion = page
    .getByRole("list", { name: "Suggestions" })
    .getByRole("listitem")
    .filter({ hasText: code });
  await expect(suggestion).toContainText("Same weekday");
  await suggestion.getByLabel("To make").fill("10");
  const others = await page.getByRole("list", { name: "Suggestions" }).getByRole("listitem").all();
  for (const row of others) {
    if ((await row.textContent())?.includes(code)) continue;
    await row.getByLabel("To make").fill("0");
  }
  await page.getByRole("button", { name: /^Plan 1 order$/ }).click();
  await expect(page).toHaveURL(/\/production\?date=\d{4}-\d{2}-\d{2}$/, { timeout: 60_000 });
  const toMake = page.getByRole("list", { name: "To make" }).first();
  await expect(toMake).toContainText(bread.name);
  await toMake
    .getByRole("listitem")
    .filter({ hasText: bread.name })
    .getByRole("link")
    .first()
    .click();
  await expect(page).toHaveURL(/\/production\/orders\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Planned", { exact: true }).first()).toBeVisible();
  await headerAction(page, "Cancel the order");
  const cancel = page.getByRole("dialog");
  await cancel.getByRole("textbox").fill("E2E plan check");
  await cancel.getByRole("button", { name: "Cancel the order" }).click();
  await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();

  // A revision replaces version 1 when put in use.
  await page.goto(v1Url);
  await expect(page.getByText("In use", { exact: true }).first()).toBeVisible();
  await headerAction(page, "Revise");
  await expect(page).toHaveURL(/\/production\/recipes\/[0-9a-f-]{36}\/edit$/, { timeout: 60_000 });
  await page.locator("#recipe-shelf").fill("2");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/production\/recipes\/[0-9a-f-]{36}$/);
  const v2Url = page.url();
  await expect(page.getByText("Version 2").first()).toBeVisible();
  await page.getByRole("button", { name: "Put in use" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Put in use" }).click();
  await expect(page.getByText("In use", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Versions" }).click();
  const versions = page.getByRole("list", { name: "Versions" });
  await expect(versions.getByRole("listitem").filter({ hasText: "Version 1" })).toContainText(
    "Retired",
  );

  // PRD-01: the variance report shows the order against the recipe.
  await page.goto("/production/variance");
  const report = page.getByRole("list", { name: "Recipes" }).getByRole("listitem").filter({
    hasText: code,
  });
  await expect(report).toContainText("Yield 90%");
  await expect(report.getByRole("table")).toContainText(flour.name);

  // Leave the shared database tidy: version 2 is retired too.
  await page.goto(v2Url);
  await expect(page.getByText("In use", { exact: true }).first()).toBeVisible();
  await headerAction(page, "Retire");
  const retire = page.getByRole("dialog");
  await retire.getByRole("textbox").fill("E2E recipe");
  await retire.getByRole("button", { name: "Retire" }).click();
  await expect(page.getByText("Retired", { exact: true }).first()).toBeVisible();
});
