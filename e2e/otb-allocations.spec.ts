import { expect, test } from "@playwright/test";
import {
  apiOf,
  productWithStock,
  purchaser,
  requirePassword,
  signIn,
  staffUser,
  uuidv7,
} from "./helpers";

/**
 * PUR-15 (D-194): an open-to-buy budget holds a purchase order that would break it until someone
 * allowed to override approves it past the budget; an allocation plan splits goods held at one
 * branch between others and is released as one transfer per branch, never beyond what is held.
 */

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const TEST_MS = 240_000;
const ORDER_QTY_MILLI = 10_000;
const ORDER_COST_PAISA = 5000;
const HELD_MILLI = 5000;
const PRICE_PAISA = 6000;
const MRP_PAISA = 6500;

test.beforeEach(() => requirePassword());

/** An approver who may not go past a budget. */
const APPROVER_PERMISSIONS = [
  "notification.view",
  "dashboard.view",
  "branch.view",
  "product.view",
  "cost.view",
  "supplier.view",
  "po.view",
  "po.approve",
];

test("a purchase order past its budget is held, then approved over it", async ({
  page,
  browser,
}) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const stamp = Date.now();
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  const category = await api.post<{ id: string; name: string }>("/categories", {
    id: uuidv7(),
    name: `E2E budgeted ${stamp}`,
  });
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const unit = units.find((entry) => entry.code === "pc") ?? units[0];
  const variantId = uuidv7();
  await api.post("/products", {
    id: uuidv7(),
    name: `E2E budgeted item ${stamp}`,
    categoryId: category.id,
    baseUnitId: unit?.id,
    saleType: "piece",
    vatRateBp: 0,
    isOnline: false,
    variants: [
      {
        id: variantId,
        name: `E2E budgeted item ${stamp}`,
        pricePaisa: PRICE_PAISA,
        mrpPaisa: MRP_PAISA,
        isDefault: true,
        barcodes: [{ generate: true, isPrimary: true }],
      },
    ],
  });

  // A small budget for the new category, this month, every branch.
  await page.goto("/purchasing/otb");
  await expect(page.getByRole("heading", { name: "Open to buy" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Add budget" }).first().click();
  const form = page.getByRole("dialog", { name: "Add a budget" });
  await form.getByRole("button", { name: "Save budget" }).click();
  await expect(form.getByText("Enter the budget")).toBeVisible();
  await form.locator("#otb-category").click();
  await page.getByRole("option", { name: category.name }).click();
  await form.locator("#otb-amount").fill("100");
  await form.getByRole("button", { name: "Save budget" }).click();
  await expect(form).toBeHidden({ timeout: ROUND_TRIP_MS });
  const row = page.getByRole("row").filter({ hasText: category.name });
  await expect(row.getByText("0% used")).toBeVisible({ timeout: ROUND_TRIP_MS });

  // A buyer drafts ৳500 against the ৳100 budget (the drafter may not approve their own order).
  if (!branch) throw new Error("No branch");
  const buyer = await purchaser(browser, page, branch);
  const buyerBranch = branch;
  const buyerApi = apiOf(buyer, () => buyerBranch);
  const supplier = await buyerApi.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E budget supplier ${stamp}`,
  });
  const order = await buyerApi.post<{ id: string }>("/purchase-orders", {
    id: uuidv7(),
    supplierId: supplier.id,
    lines: [{ variantId, qtyMilli: ORDER_QTY_MILLI, costPaisa: ORDER_COST_PAISA }],
  });
  const orderPage = `/purchasing/orders/${order.id}`;

  // An approver without the override is told who can approve it.
  const approver = await staffUser(browser, page, branch, {
    roleKey: "e2e-budget-approver",
    permissions: APPROVER_PERMISSIONS,
    label: "Budget approver",
  });
  await approver.goto(orderPage);
  await approver.getByRole("button", { name: "Approve", exact: true }).click({
    timeout: FIRST_LOAD_MS,
  });
  const held = approver.getByRole("dialog");
  await held.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(held.getByText("Held by the open-to-buy budget")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(held.getByText("takes it ৳400.00 over", { exact: false })).toBeVisible();
  await expect(
    held.getByText("Only someone allowed to override open-to-buy can approve it", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(held.getByLabel("Approve it past the budget", { exact: false })).toHaveCount(0);
  await approver.context().close();

  // The owner may go past it, once they confirm.
  await page.goto(orderPage);
  await page.getByRole("button", { name: "Approve", exact: true }).click({
    timeout: FIRST_LOAD_MS,
  });
  const approve = page.getByRole("dialog");
  await approve.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(approve.getByText("Held by the open-to-buy budget")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(approve.getByText(category.name, { exact: false })).toBeVisible();
  await approve.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(approve.getByText("Confirm approving past the budget")).toBeVisible();
  await approve.getByLabel("Approve it past the budget", { exact: false }).check();
  await approve.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(approve).toBeHidden({ timeout: ROUND_TRIP_MS });
  await buyer.context().close();

  // The budget now shows the order as spent, past the limit.
  await page.goto("/purchasing/otb");
  await expect(row.getByText("500% used")).toBeVisible({ timeout: FIRST_LOAD_MS });
});

test("an allocation plan is refused beyond stock, then released into transfers", async ({
  page,
}) => {
  test.setTimeout(TEST_MS);
  await signIn(page);
  const { api, name, branchId } = await productWithStock(page, { qtyMilli: HELD_MILLI });
  const me = await api.get<{ branches: { id: string; name: string }[] }>("/auth/me");
  const target = me.branches.find((branch) => branch.id !== branchId);
  if (!target) throw new Error("Needs a second branch");

  await page.goto("/purchasing/allocations/new");
  await expect(page.getByRole("heading", { name: "New allocation plan" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Add the SKUs to send")).toBeVisible();
  await page.locator("#plan-add").click();
  await page.keyboard.type(name);
  await page.getByRole("option", { name }).first().click();
  const card = page.getByRole("listitem").filter({ hasText: name });
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Give at least one branch a quantity")).toBeVisible();
  // More than the source holds: saved, but release is refused.
  await card.getByLabel(target.name, { exact: true }).fill("8");
  await page.getByRole("button", { name: "Save plan" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/purchasing/allocations/0"), {
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("Draft", { exact: true }).first()).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });

  await page.getByRole("button", { name: "Release" }).click();
  await page
    .getByRole("dialog", { name: "Release this plan?" })
    .getByRole("button", { name: "Release" })
    .click();
  await expect(page.getByText("does not hold enough to release", { exact: false })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText(`${name}: needs 8, holds 5`)).toBeVisible();

  // Edit down to what is held, then release: the branch gets a transfer.
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("listitem").filter({ hasText: name }).getByLabel(target.name).fill("3");
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByRole("button", { name: "Release" })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.getByRole("button", { name: "Release" }).click();
  await page
    .getByRole("dialog", { name: "Release this plan?" })
    .getByRole("button", { name: "Release" })
    .click();
  await expect(page.getByText("Released", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const transfer = page.getByRole("link", { name: "Transfer", exact: false });
  await expect(transfer).toBeVisible();

  // The released plan fits a 360 px phone: long product names wrap, nothing scrolls sideways.
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.getByRole("list", { name: "Branches" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  if (desktop) await page.setViewportSize(desktop);

  await transfer.click();
  await page.waitForURL((url) => url.pathname.startsWith("/inventory/transfers/"), {
    timeout: ROUND_TRIP_MS,
  });
});
