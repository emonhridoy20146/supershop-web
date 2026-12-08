import { expect, test } from "@playwright/test";
import {
  declineLoyaltyOffer,
  openCounter,
  password,
  productWithStock,
  requirePassword,
  signIn,
  uuidv7,
} from "./helpers";

/**
 * The till's "sale complete" banner with an invoice number branch-counter-year-serial:
 * "Sale MN-W1-2627-000019 complete" matches, "Sale complete" does not.
 */
const SALE_COMPLETE = /Sale [A-Z0-9]+-[A-Z0-9]+-\d{4}-\d{6} complete/;
/** The invoice number in that banner: "MN-W1-2627-000019" (not "Sale" or "complete"). */
const INVOICE_NO = /[A-Z0-9]+-[A-Z0-9]+-\d{4}-\d{6}/;

/**
 * 3.18 (docs/09 §1): login → create product → receive stock → sell at the POS → Z report, and
 * credit sale → collection. Products, stock and customers are set up through the API (fast and
 * repeatable); selling, closing the shift and taking the payment go through the screens.
 */
test.beforeAll(requirePassword);
// The POS is built for counters and tablets in landscape (05 §9), not phones.
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");

test("create product → receive stock → sell at the POS → Z report", async ({ page }) => {
  await signIn(page);
  const { barcode, name } = await productWithStock(page);
  const scan = await openCounter(page);
  // The price list is loaded when the POS opens; scanning twice adds to the same line.
  await scan.fill(barcode);
  await scan.press("Enter");
  await scan.fill(barcode);
  await scan.press("Enter");
  const lines = page.getByRole("listbox", { name: "Bill lines" });
  await expect(lines.getByRole("option")).toHaveCount(1);
  await expect(lines).toContainText(name);
  await expect(lines).toContainText("৳120.00");

  await page.keyboard.press("F12");
  await page.getByRole("button", { name: /^Exact/ }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(SALE_COMPLETE)).toBeVisible();

  // POS-08, POS-33: the receipt link, here by SMS (the dev gateway logs it; a spent budget skips it).
  await page.getByRole("button", { name: "Send receipt" }).click();
  const sms = page.getByRole("dialog", { name: "Send the receipt" });
  await sms.getByLabel("Send by").selectOption("sms");
  await sms.getByLabel("Mobile number").fill("12345");
  await sms.getByRole("button", { name: "Send" }).click();
  await expect(sms.getByText(/Bangladeshi mobile number/)).toBeVisible();
  await sms.getByLabel("Mobile number").fill("01712-345678");
  await sms.getByRole("button", { name: "Send" }).click();
  await expect(
    page.getByText("Receipt link sent by SMS").or(sms.getByText(/Not sent \(SMS/)),
  ).toBeVisible();
  if (await sms.isVisible()) await sms.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Close shift" }).click();
  await page.getByLabel("Number of ৳1,000").fill("1");
  await page.getByRole("button", { name: /Close with/ }).click();
  await expect(page.getByText(/Z report/)).toBeVisible();
  await expect(page.getByText("Over / short")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("heading", { name: "Open your shift" })).toBeVisible();
});

test("credit sale at the POS → collection in the back office", async ({ page }) => {
  await signIn(page);
  const { api, barcode } = await productWithStock(page);
  const phone = `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const customer = await api.post<{ id: string; code: string }>("/customers", {
    id: uuidv7(),
    name: `E2E credit ${Date.now()}`,
    phone,
  });
  await api.post("/credit-accounts", {
    customerId: customer.id,
    limitPaisa: 500_000,
    reason: "End-to-end test",
  });

  const scan = await openCounter(page);
  await scan.fill(barcode);
  await scan.press("Enter");
  await page.keyboard.press("F3");
  await page.getByLabel("Mobile number or customer code").fill(phone);
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByText(/is on the bill/).first()).toBeVisible();
  await declineLoyaltyOffer(page);

  await page.keyboard.press("F12");
  await page.getByRole("radio", { name: /Credit/ }).click();
  await page.getByRole("button", { name: /^Fill/ }).click();
  await page.getByRole("button", { name: "Add payment" }).click();
  await expect(page.getByText("On credit")).toBeVisible();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(SALE_COMPLETE)).toBeVisible();

  await page.goto(`/credit/collections/new?customer=${customer.id}`);
  await expect(page.getByText(/Owes ৳60\.00 in 1 bill/)).toBeVisible();
  await page.getByRole("button", { name: "All owed" }).click();
  await page.getByRole("button", { name: "Receive", exact: true }).click();
  await expect(page).toHaveURL(/\/credit\/collections\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("tab", { name: "Bills settled" })).toBeVisible();

  await page.goto(`/credit/${customer.id}`);
  await expect(page.getByText(/Owes: ৳0\.00/)).toBeVisible();
});

test("offline bill at the POS → kept in the browser → uploaded when the server is back", async ({
  page,
}) => {
  await signIn(page);
  const { api, barcode } = await productWithStock(page);
  const scan = await openCounter(page);

  // POS-28: the server goes out of reach; the counter keeps selling from its price list.
  await page.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
  await scan.fill(barcode);
  await scan.press("Enter");
  await page.keyboard.press("F12");
  await page.getByRole("button", { name: /^Exact/ }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(/Offline bill OFF-[0-9A-F]{8} kept/)).toBeVisible();
  const pill = page.locator("header").getByRole("button", { name: /Offline · 1 bill waiting/ });
  await expect(pill).toBeVisible();

  // The shift cannot close while the bill waits.
  await page.getByRole("button", { name: "Close shift" }).click();
  await page.getByRole("button", { name: /Close with/ }).click();
  await expect(page.getByText(/1 offline bill is still waiting to be sent/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Back online: the bill is sent and gets its invoice number on the server.
  await page.unroute("**/api/v1/**");
  await pill.click();
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(
    page.getByText("No offline bills. Everything has reached the server."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const [latest] = await api.get<{ origin: string; totals: { totalPaisa: number } }[]>(
    "/sales?pageSize=1&sort=-soldAt",
  );
  expect(latest).toMatchObject({ origin: "offline", totals: { totalPaisa: 6000 } });

  await page.getByRole("button", { name: "Close shift" }).click();
  await page.getByRole("button", { name: /Close with/ }).click();
  await expect(page.getByText(/Z report/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
});

test("sale → return at the counter (F9) → cash back", async ({ page }) => {
  await signIn(page);
  const { barcode, name } = await productWithStock(page);
  const scan = await openCounter(page);
  await scan.fill(`2*${barcode}`);
  await scan.press("Enter");
  await page.keyboard.press("F12");
  await page.getByRole("button", { name: /^Exact/ }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  const done = page.getByText(SALE_COMPLETE);
  await expect(done).toBeVisible();
  const invoiceNo = INVOICE_NO.exec(await done.innerText())?.[0] ?? "";

  // POS-09: the receipt's barcode (here typed) finds the sale; one of the two comes back.
  await page.keyboard.press("F9");
  await page.getByLabel("Invoice number").fill(invoiceNo);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByLabel(`Quantity of ${name} coming back`).fill("1");
  await page.getByLabel("Reason").fill("Wrong size");
  await expect(page.getByText("Value of the items")).toContainText("৳60.00");
  await page.getByRole("button", { name: "Take back and refund" }).click();
  await expect(page.getByText(/Cash back for Cash/)).toBeVisible();
  await expect(page.getByText("Hand over the cash from the drawer.")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
});

test("sale → void in the back office with a manager's PIN", async ({ page }) => {
  await signIn(page);
  const { api, barcode } = await productWithStock(page);
  // The test owner approves with their own PIN (set here; never a real one).
  const pin = "730541";
  await api.post("/auth/pin", { currentPassword: password, pin });
  const me = await api.get<{ user: { name: string } }>("/auth/me");

  const scan = await openCounter(page);
  await scan.fill(barcode);
  await scan.press("Enter");
  await page.keyboard.press("F12");
  await page.getByRole("button", { name: /^Exact/ }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(SALE_COMPLETE)).toBeVisible();
  const [sale] = await api.get<{ id: string; invoiceNo: string }[]>(
    "/sales?pageSize=1&sort=-soldAt",
  );
  if (!sale) throw new Error("The sale is not listed");

  await page.goto(`/sales/${sale.id}`);
  await expect(page.getByRole("heading", { name: sale.invoiceNo })).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Void sale" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Approved by" }).click();
  await page.getByRole("option", { name: me.user.name, exact: true }).click();
  await dialog.getByLabel("Manager PIN").fill(pin);
  await dialog.getByLabel("Reason").fill("Customer changed their mind at the counter");
  await dialog.getByRole("button", { name: "Void the sale" }).click();
  await expect(page.getByText(/Voided .*Customer changed their mind/)).toBeVisible();
  await expect(page.getByText("Voided", { exact: true }).first()).toBeVisible();
});
