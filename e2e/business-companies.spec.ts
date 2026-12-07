import { expect, test } from "@playwright/test";
import type { BusinessCustomerDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.21 (B2B-01, B2B-03, B2B-08): companies in the back office. The owner adds a company
 * with a new customer record, terms and a second address; a wrong BIN is refused at the field;
 * on its page the terms show, a portal buyer is added and edited, the company goes on hold and
 * back, and an edit changes its terms.
 */
test.beforeEach(requirePassword);

const STAMP_DIGITS = 6;
const TERMS_DAYS = 15;
const NEW_TERMS_DAYS = 30;
const SHORT_BIN = "12";
const BIN = "123456789";
const ADDRESSES = 2;

test("a company is added, given a buyer, held and edited", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const legalName = `E2E Wholesale ${stamp} Ltd`;

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Business sales" }).first().click();
  await expect(page.getByRole("heading", { name: "Companies" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "Add company" }).first().click();

  await page.getByLabel("Name at the shop").fill(`E2E Store ${stamp}`);
  await page.getByLabel("Mobile number").fill(`0191${stamp}0`);
  await page.getByLabel("Legal name").fill(legalName);
  await page.getByLabel("BIN").fill(SHORT_BIN);
  await page.getByLabel("Payment terms (days)").fill(String(TERMS_DAYS));
  await page.getByLabel("Delivery charge").fill("200");
  await page.getByRole("checkbox", { name: "Saturday" }).check();
  await page.getByLabel("House and road").first().fill("4 Bazar Road");
  await page.getByLabel("Area or union").first().fill("Sadar");
  await page.getByRole("button", { name: "Add an address" }).click();
  const second = page.getByRole("region", { name: "Address 2" });
  await second.getByLabel("Name").fill("Warehouse");
  await page.getByLabel("House and road").nth(1).fill("Plot 9, BSCIC");
  await page.getByLabel("Area or union").nth(1).fill("Kalitola");
  await page.getByRole("button", { name: "Add company" }).click();
  await expect(page.getByText("Check the fields marked in red.")).toBeVisible();
  await page.getByLabel("BIN").fill(BIN);
  await page.getByRole("button", { name: "Add company" }).click();

  await expect(page.getByRole("heading", { name: legalName })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText(`${TERMS_DAYS} days`).first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Delivery addresses" })).toContainText("Warehouse");
  await expect(page.getByText("No credit account")).toBeVisible();
  const companyId = page.url().split("/").pop() ?? "";

  // A portal buyer: added with their mobile, then made an approver.
  await page.getByRole("tab", { name: "Portal buyers", exact: false }).click();
  await page.getByRole("button", { name: "Add a buyer" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add buyer" }).click();
  await expect(dialog.getByText("Enter the buyer's name")).toBeVisible();
  await dialog.getByLabel("Name").fill("Karim Buyer");
  await dialog.getByLabel("Mobile number").fill(`0171${stamp}1`);
  await dialog.getByRole("button", { name: "Add buyer" }).click();
  await expect(dialog).toBeHidden();
  const buyers = page.getByRole("list", { name: "Portal buyers" });
  await expect(buyers).toContainText("Karim Buyer");
  await buyers.getByRole("button", { name: "Edit Karim Buyer" }).click();
  await dialog.getByLabel("Approver").check();
  await dialog.getByRole("button", { name: "Save buyer" }).click();
  await expect(dialog).toBeHidden();
  await expect(buyers).toContainText("Places and approves orders");

  // On hold and back; an active company can be sold to.
  await expect(page.getByRole("button", { name: "New order" })).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Put on hold" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Put on hold" }).click();
  await expect(page.getByText("On hold").first()).toBeVisible();
  await expect
    .poll(async () => (await api.get<BusinessCustomerDto>(`/b2b/customers/${companyId}`)).status)
    .toBe("on_hold");
  await expect(page.getByRole("button", { name: "New order" })).toHaveCount(0);
  await page.getByRole("button", { name: "Make active" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make active" }).click();
  await expect
    .poll(async () => (await api.get<BusinessCustomerDto>(`/b2b/customers/${companyId}`)).status)
    .toBe("active");

  // The terms change on the edit form.
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Payment terms (days)")).toHaveValue(String(TERMS_DAYS));
  await page.getByLabel("Payment terms (days)").fill(String(NEW_TERMS_DAYS));
  await page.getByRole("button", { name: "Save company" }).click();
  await expect(page.getByRole("heading", { name: legalName, exact: true })).toBeVisible();
  const saved = await api.get<BusinessCustomerDto>(`/b2b/customers/${companyId}`);
  expect(saved).toMatchObject({
    paymentTermsDays: NEW_TERMS_DAYS,
    bin: BIN,
    deliveryWeekdays: ["sat"],
  });
  expect(saved.addresses).toHaveLength(ADDRESSES);
  expect(saved.buyers[0]?.role).toBe("approver");

  // The list finds it.
  await page.goto("/business-sales/customers");
  await page.getByPlaceholder("Search name, code, BIN or phone").fill(stamp);
  await expect(page.getByRole("table")).toContainText(legalName);
});
