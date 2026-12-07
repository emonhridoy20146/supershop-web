import { expect, test } from "@playwright/test";
import { openCounter, productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.19, POS part (POS-23, MKT-05/06, D-169): a bill paid partly by gift card (checked with the
 * server, shown masked) and partly in cash, the card's balance taken, and a return of part of the
 * bill putting the card's share back onto the same card.
 */
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");
test.beforeEach(requirePassword);

/**
 * The till's banner: "Sale MN-W1-2627-000019 complete" matches, "Sale complete" does not.
 * https://regex101.com/?regex=Sale%20%5BA-Z0-9%5D%2B-%5BA-Z0-9%5D%2B-%5Cd%7B4%7D-%5Cd%7B6%7D%20complete
 */
const SALE_COMPLETE = /Sale [A-Z0-9]+-[A-Z0-9]+-\d{4}-\d{6} complete/;
/**
 * The invoice number in it: "MN-W1-2627-000019" matches, "MN-2627" does not.
 * https://regex101.com/?regex=%5BA-Z0-9%5D%2B-%5BA-Z0-9%5D%2B-%5Cd%7B4%7D-%5Cd%7B6%7D
 */
const INVOICE_NO = /[A-Z0-9]+-[A-Z0-9]+-\d{4}-\d{6}/;
/**
 * The quick-cash button for the exact amount: "Exact ৳20.00" matches, "৳50.00" does not.
 * https://regex101.com/?regex=%5EExact
 */
const EXACT_CASH = /^Exact/;
/**
 * The till's complete button with its shortcut: "Complete sale F12" matches, "Complete" does not.
 * https://regex101.com/?regex=Complete%20sale
 */
const COMPLETE_SALE = /Complete sale/;
const LAST_FOUR = 4;
const CARD_DIGITS = 16;
/** ৳100 on the card: less than the ৳120 bill (two at ৳60), so cash pays the rest. */
const CARD_LOAD_PAISA = 10_000;

test("pay part of a bill by gift card, then return onto the card", async ({ page }) => {
  await signIn(page);
  const { api, barcode, name } = await productWithStock(page);
  const stamp = String(Date.now());
  const sold = await api.post<{ cards: { id: string; code: string | null }[] }>(
    "/gift-cards/sales",
    {
      id: uuidv7(),
      cards: [{ code: null, amountPaisa: CARD_LOAD_PAISA }],
      method: "bkash",
      reference: `E2E${stamp}`,
    },
  );
  const card = sold.cards[0];
  const code = card?.code ?? "";
  expect(code).toHaveLength(CARD_DIGITS);
  const masked = `•••• •••• •••• ${code.slice(-LAST_FOUR)}`;

  const scan = await openCounter(page);
  await scan.fill(`2*${barcode}`);
  await scan.press("Enter");
  await page.keyboard.press("F12");
  await page.getByRole("radio", { name: "Gift card" }).click();
  const number = page.getByLabel("Gift card number");
  await number.fill("1234");
  await page.getByRole("button", { name: "Add payment" }).click();
  await expect(page.getByText("Scan or type the gift card number")).toBeVisible();

  // With no amount typed, the card pays what is due up to its balance (৳100 of ৳120).
  await number.fill(code);
  await page.getByRole("button", { name: "Add payment" }).click();
  const paid = page.getByRole("list", { name: "Payments" });
  await expect(paid.getByText(masked)).toBeVisible();
  await expect(paid.getByText("৳100.00")).toBeVisible();
  await expect(paid.getByText(code)).toHaveCount(0);

  // The same card twice is refused before asking the server.
  await number.fill(code);
  await page.getByRole("button", { name: "Add payment" }).click();
  await expect(page.getByText("This card is already on the bill")).toBeVisible();
  await number.fill("");

  await page.getByRole("radio", { name: "Cash" }).click();
  await page.getByRole("button", { name: EXACT_CASH }).click();
  await page.getByRole("button", { name: COMPLETE_SALE }).click();
  const done = page.getByText(SALE_COMPLETE);
  await expect(done).toBeVisible();
  const invoiceNo = INVOICE_NO.exec(await done.innerText())?.[0] ?? "";

  const spent = await api.get<{ balancePaisa: number }>(`/gift-cards/${card?.id ?? ""}`);
  expect(spent.balancePaisa).toBe(0);

  // One of the two comes back: the card's share goes back onto the card, the rest in cash.
  await page.keyboard.press("F9");
  await page.getByLabel("Invoice number").fill(invoiceNo);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByLabel(`Quantity of ${name} coming back`).fill("1");
  await page.getByLabel("Reason").fill("Wrong size");
  await page.getByRole("button", { name: "Take back and refund" }).click();
  await expect(page.getByText("Back onto the gift card for Gift card")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  const refunded = await api.get<{ balancePaisa: number }>(`/gift-cards/${card?.id ?? ""}`);
  expect(refunded.balancePaisa).toBeGreaterThan(0);
  const entries = await api.get<{ kind: string }[]>(`/gift-cards/${card?.id ?? ""}/entries`);
  expect(entries.map((entry) => entry.kind)).toEqual(["refund", "redeem", "sale"]);
});
