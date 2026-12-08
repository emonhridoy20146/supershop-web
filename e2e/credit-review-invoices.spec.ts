import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { apiOf, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E8 web part (CRD-21, CRD-23; D-198, D-199): the credit limit review list and the
 * account's suggestion applied as an ordinary limit change; monthly consolidated invoices issued
 * from the account page, the month invoice list and its setting on the rules page.
 */
test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

const PHONE_DIGITS = 8;
const LIMIT_PAISA = 1_000_000;
const OLD_DEBT_PAISA = 200_000;
const OVERDUE_DAYS = 45;
const MS_PER_DAY = 86_400_000;
/** The API project, to run its development history seed (`E2E_API_DIR`, e.g. ../api). */
const API_DIR = process.env.E2E_API_DIR ?? "";
/** Back far enough to cover all of last month. */
const SEED_DAYS = "40";
const SEED_MS = 300_000;
/** Enough for 40 days of one bill each (up to 4 units a bill). */
const SEED_STOCK_MILLI = 200_000;

const dhakaDate = (msAgo: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(Date.now() - msAgo));

async function creditCustomer(
  api: ReturnType<typeof apiOf>,
  name: string,
  phone: string,
  accountType: "household" | "institutional",
) {
  const customer = await api.post<{ id: string }>("/customers", { id: uuidv7(), name, phone });
  await api.post("/credit-accounts", {
    customerId: customer.id,
    limitPaisa: LIMIT_PAISA,
    accountType,
    reason: "E2E credit account",
  });
  return customer.id;
}

test("a limit review suggestion is applied as a limit change", async ({ page }) => {
  const stamp = Date.now();
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branchId = me.branches[0]?.id ?? null;
  const customerId = await creditCustomer(
    api,
    `E2E review ${stamp}`,
    `015${String(stamp).slice(-PHONE_DIGITS)}`,
    "household",
  );
  // An old khata debt 45 days overdue: the review suggests lowering the limit to the balance.
  await api.post(`/credit-accounts/${customerId}/opening-balances`, {
    id: uuidv7(),
    amountPaisa: OLD_DEBT_PAISA,
    dueDate: dhakaDate(OVERDUE_DAYS * MS_PER_DAY),
    reference: `KH-${stamp}`,
    reason: "Paper khata",
  });

  await page.goto("/credit/limit-review");
  await expect(page.getByRole("heading", { name: "Credit limit review" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Lower", { exact: true }).first()).toBeVisible();

  await page.goto(`/credit/${customerId}`);
  await expect(page.getByText("Has bills more than 30 days overdue now")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Apply ৳2,000.00" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Change the credit limit" })).toBeVisible();
  await expect(dialog.getByLabel("New limit")).toHaveValue("2000.00");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  // The limit history keeps the review's reason: "Limit review 2026-06-01 to …: Has bills …".
  const history = page.getByRole("listitem").filter({ hasText: "৳10,000.00 → ৳2,000.00" });
  await expect(history.getByText("Has bills more than 30 days overdue now")).toBeVisible();
  // Applied: the account now matches its use.
  await expect(page.getByText("Limit matches how the account is used")).toBeVisible();
});

test("monthly invoices: issuing, the list and the setting", async ({ page }) => {
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const customerId = await creditCustomer(
    api,
    `E2E school ${stamp}`,
    `013${String(stamp).slice(-PHONE_DIGITS)}`,
    "institutional",
  );

  await page.goto(`/credit/${customerId}`);
  await page.getByRole("tab", { name: "Monthly invoices" }).click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("No monthly invoices")).toBeVisible();
  await page.getByRole("button", { name: "Issue invoice" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Month").fill(dhakaDate(0).slice(0, "YYYY-MM".length));
  await dialog.getByRole("button", { name: "Issue invoice" }).click();
  await expect(dialog.getByText("Only a month that has ended can be invoiced")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/credit/month-invoices");
  await expect(page.getByRole("heading", { name: "Monthly invoices" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  // Last month (the default): nothing was bought on credit, so the server refuses with its reason.
  await page.getByRole("button", { name: "Issue invoice" }).click();
  await dialog.getByRole("combobox", { name: "Customer" }).click();
  await page.getByPlaceholder("Search…").fill(`E2E school ${stamp}`);
  await page.getByRole("option", { name: `E2E school ${stamp}` }).click();
  await dialog.getByRole("button", { name: "Issue invoice" }).click();
  await expect(dialog.getByText("The customer bought nothing on credit that month")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.keyboard.press("Escape");

  await page.goto("/settings/rules");
  await expect(page.getByText("Monthly consolidated invoice for", { exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(
    page.getByText("Credit limit review period (months)", { exact: true }),
  ).toBeVisible();
});

test("a month with bills on credit is invoiced", async ({ page }) => {
  test.skip(!API_DIR, "Set E2E_API_DIR to the API project to seed last month's credit bills");
  test.setTimeout(SEED_MS);
  const stamp = Date.now();
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("The owner has no branch");
  const name = `E2E month ${stamp}`;
  const customerId = await creditCustomer(
    api,
    name,
    `014${String(stamp).slice(-PHONE_DIGITS)}`,
    "institutional",
  );
  // A product of its own, so no other spec's recall or price change gets in the seed's way.
  const { barcode } = await productWithStock(page, { qtyMilli: SEED_STOCK_MILLI });
  const [found] = await api.get<{ sku: string }[]>(`/catalog/search?q=${barcode}`);
  if (!found) throw new Error("The new product is not in the catalog");
  // Last month's bills, put on the account by the development seed (no route back-dates a sale).
  execFileSync(
    "pnpm",
    [
      "db:seed:history",
      "--branch",
      branchId,
      "--days",
      SEED_DAYS,
      "--per-day",
      "1",
      "--skus",
      found.sku,
      "--credit-customer",
      customerId,
    ],
    { cwd: API_DIR, stdio: "ignore", timeout: SEED_MS },
  );

  await page.goto(`/credit/${customerId}`);
  await page.getByRole("tab", { name: "Monthly invoices" }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("button", { name: "Issue invoice" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Issue invoice" }).click();
  await expect(page.getByText("issued", { exact: false })).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByRole("heading", { name, exact: false })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const sales = page.getByRole("table", { name: "Sales of the month" });
  await expect(sales.getByRole("link").first()).toBeVisible();
});
