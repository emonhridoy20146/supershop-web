import { expect, test, type Browser, type Page } from "@playwright/test";
import { apiOf, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.20 on API 6.6 (SRM-01, 02, 11): a requisition approved by someone other than its
 * requester becomes a draft purchase order; an RFQ to two suppliers is quoted, compared and
 * awarded; a price list prepared by the purchaser is approved by the owner.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

async function addProduct(page: Page, label: string, name: string) {
  await page.getByRole("combobox", { name: label }).click();
  await page.getByPlaceholder(/Search or scan/).fill(name);
  await page
    .getByRole("option", { name: new RegExp(name) })
    .first()
    .click();
}

/** The purchaser's procurement permissions (Playwright cannot load the shared package). */
const PURCHASER_PERMISSIONS = [
  "notification.view",
  "dashboard.view",
  "branch.view",
  "product.view",
  "cost.view",
  "stock.view",
  "supplier.view",
  "supplier.manage",
  "po.view",
  "po.create",
  "po.cancel",
  "po.share",
  "grn.view",
  "purchase_return.view",
  "requisition.create",
  "requisition.approve",
  "rfq.manage",
  "rfq.award",
  "price_list.manage",
  "report.purchase",
];

/** A purchaser at the first branch, signed in in a browser of their own. */
async function purchaser(browser: Browser, page: Page, branchId: string) {
  const owner = apiOf(page, () => null);
  const roles = await owner.get<{ id: string; key: string }[]>("/roles?pageSize=100");
  // A database seeded before the purchaser role existed gets a custom role with its permissions.
  const role =
    roles.find((entry) => entry.key === "purchaser") ??
    (await owner.post<{ id: string }>("/roles", {
      id: uuidv7(),
      name: `E2E purchaser ${Date.now().toString(36)}`,
      permissions: PURCHASER_PERMISSIONS,
    }));
  const username = `e2ebuyer${Date.now().toString(36)}`;
  const password = `Buyer-${Date.now()}!x`;
  await owner.post("/users", {
    id: uuidv7(),
    name: "E2E Purchaser",
    username,
    roleIds: [role.id],
    branchIds: [branchId],
    password,
  });
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto("/login");
  await other.getByLabel("Phone number or username").fill(username);
  await other.getByLabel("Password", { exact: true }).fill(password);
  await other.getByRole("button", { name: "Sign in" }).click();
  await expect(other).toHaveURL(/\/dashboard$|\/change-password/, { timeout: 60_000 });
  if (other.url().includes("change-password")) {
    const next = `${password}2`;
    await other.getByLabel(/Temporary password|Current password/).fill(password);
    await other.getByLabel("New password", { exact: true }).fill(next);
    await other.getByLabel(/Repeat/).fill(next);
    await other.getByRole("button", { name: /Change password/ }).click();
    await expect(other).toHaveURL(/\/dashboard$/, { timeout: 60_000 });
  }
  return other;
}

test("requisition → approve → PO; RFQ → quotes → award; price list → approve", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const { api, name, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  const buyer = await purchaser(browser, page, branchId);
  const suppliers = await Promise.all(
    ["A", "B"].map((letter) =>
      api.post<{ id: string; name: string }>("/suppliers", {
        id: uuidv7(),
        name: `E2E quote supplier ${letter} ${Date.now()}`,
      }),
    ),
  );
  const [first, second] = suppliers;
  if (!first || !second) throw new Error("No suppliers");

  // SRM-01: the owner asks; the purchaser approves and orders.
  await page.goto("/purchasing/requisitions/new");
  await addProduct(page, "Products needed", name);
  await page
    .getByRole("spinbutton")
    .or(page.getByLabel(/^Quantity of/))
    .first()
    .fill("12");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/purchasing\/requisitions\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  const requisitionUrl = page.url();
  await page.getByRole("button", { name: "Send for approval" }).click();
  await expect(page.getByText(/sent for approval/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);

  await buyer.goto(requisitionUrl);
  await buyer.getByRole("button", { name: "Approve", exact: true }).click();
  await buyer.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(buyer.getByText("Requisition approved")).toBeVisible();
  await buyer.getByRole("button", { name: "Make purchase orders" }).click();
  const consolidate = buyer.getByRole("dialog");
  await expect(consolidate.getByText(/1 product to order/)).toBeVisible();
  const supplierChoice = consolidate.getByRole("combobox", { name: /Supplier for/ });
  if ((await supplierChoice.textContent())?.includes("Choose the supplier")) {
    await supplierChoice.click();
    await buyer.getByRole("option").first().click();
  }
  await consolidate.getByLabel(/^Cost of/).fill("40");
  await consolidate.getByRole("button", { name: "Make draft orders" }).click();
  await expect(buyer).toHaveURL(/\/purchasing\/orders\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await page.goto(requisitionUrl);
  await expect(page.getByText("Ordered", { exact: true }).first()).toBeVisible();

  // SRM-02: two suppliers quote; the cheaper one is awarded by default.
  await page.goto("/purchasing/rfqs/new");
  for (const supplier of [first, second]) {
    await page.getByRole("combobox", { name: "Invite suppliers" }).click();
    await page.getByPlaceholder(/Search/).fill(supplier.name);
    await page
      .getByRole("option", { name: new RegExp(supplier.name) })
      .first()
      .click();
  }
  await addProduct(page, "Products to quote", name);
  await page
    .getByLabel(/^Quantity of/)
    .first()
    .fill("50");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/purchasing\/rfqs\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await page.getByRole("button", { name: "Send to suppliers" }).click();
  await expect(page.getByText(/RFQ sent/)).toBeVisible();
  for (const [supplier, cost] of [
    [first, "42"],
    [second, "39.50"],
  ] as const) {
    await page.getByRole("button", { name: `Enter quote from ${supplier.name}` }).click();
    const quote = page.getByRole("dialog");
    await quote.getByLabel(/^Cost of/).fill(cost);
    await quote.getByLabel(/^Lead days/).fill(supplier === first ? "2" : "5");
    await quote.getByRole("button", { name: "Record quote" }).click();
    await expect(page.getByText(`Quote from ${supplier.name} recorded`)).toBeVisible();
  }
  await page.getByRole("tab", { name: "Comparison" }).click();
  const cheapest = page
    .getByRole("listitem")
    .filter({ hasText: second.name })
    .filter({ hasText: "Lowest" });
  await expect(cheapest.first()).toBeVisible();
  await page.getByRole("button", { name: "Award", exact: true }).click();
  const award = page.getByRole("dialog");
  await expect(award.getByRole("combobox", { name: /Supplier for/ })).toContainText(second.name);
  await award.getByRole("button", { name: "Award" }).click();
  await expect(page.getByText(/Awarded — 1 draft purchase order/)).toBeVisible();

  // SRM-11: the purchaser prepares new costs; the owner approves them.
  await buyer.goto("/purchasing/price-lists/new");
  await buyer.getByRole("combobox", { name: "Supplier" }).click();
  await buyer.getByPlaceholder(/Search/).fill(first.name);
  await buyer
    .getByRole("option", { name: new RegExp(first.name) })
    .first()
    .click();
  await buyer.getByLabel("Costs from").fill(new Date().toISOString().slice(0, 10));
  await addProduct(buyer, "Add a product", name);
  await buyer
    .getByLabel(/^Cost of/)
    .first()
    .fill("44");
  await buyer.getByRole("button", { name: "Save draft" }).click();
  await expect(buyer).toHaveURL(/\/purchasing\/price-lists\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  const priceListUrl = buyer.url();
  await buyer.getByRole("button", { name: "Send for approval" }).click();
  await expect(buyer.getByText("Sent for approval")).toBeVisible();

  await page.goto(priceListUrl);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: "Approve" })
    .click();
  await expect(page.getByText("Price list approved")).toBeVisible();

  // A new order from that supplier starts at the approved cost (৳44), not the last one paid.
  await page.goto("/purchasing/orders/new");
  await page.getByRole("combobox", { name: "Supplier" }).click();
  await page.getByPlaceholder(/Search/).fill(first.name);
  await page
    .getByRole("option", { name: new RegExp(first.name) })
    .first()
    .click();
  await addProduct(page, "Items", name);
  await expect(page.getByLabel(/^Cost per .* of/).first()).toHaveValue(/^44(\.00)?$/);
  await expect(page.getByText(/^Price list ৳44\.00/)).toBeVisible();
  await buyer.context().close();
});
