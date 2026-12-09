import { expect, test, type Page } from "@playwright/test";
import { apiOf, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 8.E2 web (VAT-21, D-241): a legal hold placed from a customer's own page and one on a sale
 * from the list, both shown on System health; the placer cannot release their own hold while the
 * two-person rule is on, and can once it is turned off on the rules page. A supplier invoice is
 * found in the picker by typing part of its number. Every hold this test places is released and
 * the rule goes back to what it was in `finally`.
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const LONG_TEST_MS = 240_000;
/** The receipt `productWithStock` posts: 20 pieces at ৳40. */
const RECEIPT_PAISA = 80_000;
/** Typed into the picker: the last digits of the case number and "-inv", in lower case. */
const TYPED_DIGITS = -6;
const TWO_PERSON_KEY = "security.legalHoldTwoPersonRelease";
const RULE_LABEL = "A legal hold is released by someone else";

/** The form's address with a record handed over: matches "/compliance/legal-holds/new?subjectType=customer", not "/compliance/legal-holds/new". */
const NEW_WITH_RECORD = /\/compliance\/legal-holds\/new\?/;
/** One hold's page: matches "/compliance/legal-holds/0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b", not "/compliance/legal-holds/new". */
const HOLD_PAGE = /\/compliance\/legal-holds\/[0-9a-f-]{36}$/;
/** The retention card's hold line: matches "1 legal hold is active" and "3 legal holds are active", not "No legal hold is active". */
const HOLDS_ACTIVE = /\d+ legal holds? (is|are) active/;

type Setting = { key: string; value: unknown };
type Hold = { id: string; reference: string; status: "active" | "released" };
type Invoice = { id: string; invoiceNo: string; supplier: { name: string } };

/** Today in Dhaka, as the API's business date: "2026-12-09". */
const businessToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

/** Runs a page-header action, from its button or from the "More actions" menu. */
async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, field: string, option: string) {
  await page.getByRole("combobox", { name: field }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Sets the two-person rule on the rules page and waits for it to be saved. */
async function setTwoPersonRule(page: Page, on: boolean) {
  await page.goto("/settings/rules");
  const rule = page.getByRole("switch", { name: RULE_LABEL });
  await expect(rule).toBeVisible({ timeout: FIRST_LOAD_MS });
  if ((await rule.isChecked()) !== on) await rule.click();
  await expect(rule).toBeChecked({ checked: on, timeout: ROUND_TRIP_MS });
  await expect(rule).toBeEnabled({ timeout: ROUND_TRIP_MS });
}

test("legal holds: placed from a record and from the list, kept from the placer, released", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const settings = await api.get<Setting[]>("/settings");
  const original = settings.find((setting) => setting.key === TWO_PERSON_KEY)?.value;
  const reference = `E2E-LH-${Date.now()}`;
  const [customer] =
    await api.get<{ id: string; code: string; name: string }[]>("/customers?pageSize=1");
  if (!customer) throw new Error("The seed has no customer");
  const customerLabel = `${customer.code} · ${customer.name}`;
  try {
    // From the customer's own page: the form starts on that customer.
    await page.goto(`/customers/${customer.id}`);
    await expect(page.getByText(customer.code).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
    await headerAction(page, "Place a legal hold");
    await expect(page).toHaveURL(NEW_WITH_RECORD);
    await expect(page.getByRole("heading", { name: "Place a legal hold" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Hold" })).toHaveText("Customer");
    await expect(page.getByRole("combobox", { name: "Customer" })).toHaveText(customerLabel);

    await page.getByRole("button", { name: "Place hold" }).click();
    await expect(page.getByText("Enter the first date to hold")).toBeVisible();
    await expect(page.getByText("Enter the case, notice or letter number")).toBeVisible();
    await expect(page.getByText("Write why the records are held")).toBeVisible();

    await page.getByLabel("From").fill("2026-01-01");
    await page.getByLabel("Case, notice or letter number").fill(`${reference}-C`);
    await page.getByLabel("Reason").fill("Consumer court case: keep the customer's records.");
    await page.getByRole("button", { name: "Place hold" }).click();
    await expect(page.getByText("Legal hold placed")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(page).toHaveURL(HOLD_PAGE);
    const customerHold = page.url();
    await expect(
      page.getByRole("heading", { name: `Customer · ${customerLabel}`, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("Active", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("From 1 Jan 2026, and every record after")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open the held record" })).toHaveAttribute(
      "href",
      `/customers/${customer.id}`,
    );
    // The placer cannot release it while the two-person rule is on (the default).
    if (original !== false) {
      await expect(page.getByText("Someone else releases it")).toBeVisible();
      await expect(page.getByRole("button", { name: "Release hold" })).toHaveCount(0);
    }

    // The customer's page now carries the hold, linked.
    await page.goto(`/customers/${customer.id}`);
    const badge = page.getByRole("link", { name: "Legal hold", exact: true });
    await expect(badge).toBeVisible({ timeout: FIRST_LOAD_MS });
    await badge.click();
    await expect(page).toHaveURL(customerHold);

    // From the list: a hold on one sale, found by typing.
    await page.goto("/compliance/legal-holds");
    await expect(page.getByRole("cell", { name: `${reference}-C` })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await headerAction(page, "Place a legal hold");
    await choose(page, "Hold", "Document");
    await choose(page, "Kind of document", "Sale");
    await page.getByRole("combobox", { name: "Sale" }).click();
    const firstSale = page.getByRole("option").first();
    await expect(firstSale).toBeVisible({ timeout: ROUND_TRIP_MS });
    const invoiceNo = (await firstSale.innerText()).trim();
    await firstSale.click();
    await expect(page.getByRole("combobox", { name: "Sale" })).toHaveText(invoiceNo);
    await page.getByLabel("From").fill("2026-02-01");
    await page.getByLabel("To", { exact: true }).fill("2026-01-31");
    await page.getByLabel("Case, notice or letter number").fill(`${reference}-S`);
    await page.getByLabel("Reason").fill("NBR audit letter asks for this invoice.");
    await page.getByRole("button", { name: "Place hold" }).click();
    await expect(page.getByText("Ends before it starts")).toBeVisible();
    await page.getByLabel("To", { exact: true }).fill("2026-06-30");
    await page.getByRole("button", { name: "Place hold" }).click();
    await expect(page.getByText("Legal hold placed")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(
      page.getByRole("heading", { name: `Sale · ${invoiceNo}`, level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("1 Feb 2026 to 30 Jun 2026")).toBeVisible();

    // A supplier invoice, found by typing part of its number.
    const { receiptId } = await productWithStock(page);
    const invoice = await api.post<Invoice>("/supplier-invoices", {
      id: uuidv7(),
      goodsReceiptId: receiptId,
      invoiceNo: `${reference}-INV`,
      invoiceDate: businessToday(),
      subtotalPaisa: RECEIPT_PAISA,
      vatPaisa: 0,
    });
    const invoiceLabel = `${invoice.invoiceNo} · ${invoice.supplier.name}`;
    await page.goto("/compliance/legal-holds/new");
    await choose(page, "Hold", "Document");
    await choose(page, "Kind of document", "Supplier invoice");
    await page.getByRole("combobox", { name: "Supplier invoice" }).click();
    await page.getByPlaceholder("Search…").fill(`${reference.slice(TYPED_DIGITS)}-inv`);
    const found = page.getByRole("option", { name: invoiceLabel, exact: true });
    await expect(found).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(page.getByRole("option")).toHaveCount(1);
    await found.click();
    await page.getByLabel("From").fill("2026-01-01");
    await page.getByLabel("Case, notice or letter number").fill(`${reference}-I`);
    await page.getByLabel("Reason").fill("VAT audit asks for this purchase bill.");
    await page.getByRole("button", { name: "Place hold" }).click();
    await expect(page.getByText("Legal hold placed")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(
      page.getByRole("heading", { name: `Supplier invoice · ${invoice.invoiceNo}`, level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Open the held record" })).toHaveAttribute(
      "href",
      `/purchasing/invoices/${invoice.id}`,
    );

    // System health says active holds override the periods.
    await page.goto("/system/health");
    const kept = page.locator("#health-retention");
    await expect(kept.getByText(HOLDS_ACTIVE)).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(kept.getByRole("link", { name: "See the legal holds" })).toHaveAttribute(
      "href",
      "/compliance/legal-holds",
    );

    // With the rule off, the placer releases the customer hold.
    await setTwoPersonRule(page, false);
    await page.goto(customerHold);
    await page.getByRole("button", { name: "Release hold" }).click();
    const dialog = page.getByRole("dialog", { name: "Release the hold" });
    await dialog.getByRole("button", { name: "Release hold" }).click();
    await expect(dialog.getByText("Write why the hold ends")).toBeVisible();
    await dialog.getByLabel("Why the hold ends").fill("The case was settled.");
    await dialog.getByRole("button", { name: "Release hold" }).click();
    await expect(page.getByText("Legal hold released")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Released", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("The case was settled.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Release hold" })).toHaveCount(0);
    await page.goto(`/customers/${customer.id}`);
    await expect(page.getByText(customer.code).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(page.getByRole("link", { name: "Legal hold", exact: true })).toHaveCount(0);

    // The list keeps it under Released.
    await page.goto("/compliance/legal-holds");
    await expect(page.getByRole("cell", { name: `${reference}-S` })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(page.getByRole("cell", { name: `${reference}-C` })).toHaveCount(0);
    await choose(page, "Status", "Released");
    await expect(page.getByRole("cell", { name: `${reference}-C` })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
  } finally {
    // Release whatever this test left held, then put the rule back.
    await api.put(`/settings/${TWO_PERSON_KEY}`, { value: false });
    const left = await api.get<Hold[]>("/legal-holds?status=active&pageSize=100");
    await Promise.all(
      left
        .filter((entry) => entry.reference.startsWith(reference))
        .map((hold) =>
          api.post(`/legal-holds/${hold.id}/release`, { reason: "End of the e2e test." }),
        ),
    );
    await api.put(`/settings/${TWO_PERSON_KEY}`, { value: original ?? true });
  }
});
