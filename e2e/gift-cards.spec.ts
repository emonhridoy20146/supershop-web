import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.7 web part of 7.18 (MKT-05, MKT-06, D-169): selling an e-card and a printed card at the
 * counter with the numbers shown once, the sale document, lookup by number, block, unblock and
 * adjust, the public balance check, printed batches and complimentary cards, and a customer's
 * wallet: top-up, cashback, pay-out and the limit.
 */
test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

/** Runs a page-header action, from its button or from the "More actions" menu. */
async function headerAction(page: Page, name: string) {
  // An open or closing dialog hides the page from role queries.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const button = page.getByRole("button", { name, exact: true });
  if (await button.isVisible()) return button.click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, field: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: field }).first().click();
  await page.getByRole("option", { name: option }).first().click();
}

/** Everything but digits: "1234 5678" → "12345678". */
const NON_DIGITS = /\D/g;
/** A full card number: "1234567890123456" matches, "1234 5678 9012 3456" and "123" do not. */
const CARD_NUMBER = /^\d{16}$/;
/** A card page: "/gift-cards/01a2…-…" matches, "/gift-cards/sell" does not. */
const CARD_PAGE = /\/gift-cards\/[0-9a-f-]{36}$/;
/** A wallet document: "/wallets/transactions/01a2…" matches, "/customers/…" does not. */
const WALLET_DOCUMENT = /\/wallets\/transactions\//;
/** Groups of four digits: "1234567890123456" → "1234 5678 9012 3456 ". */
const GROUP_OF_FOUR = /(\d{4})/g;
/** The customer page's wallet tab: "?tab=wallet" matches, "?tab=points" does not. */
const WALLET_TAB = /tab=wallet/;
const LAST_FOUR = 4;
const PHONE_DIGITS = 8;
const BATCH_COUNT = 3;

const digitsOf = (text: string | null) => (text ?? "").replace(NON_DIGITS, "");
const lastFour = (code: string) => code.slice(-LAST_FOUR);
const masked = (code: string) => `•••• •••• •••• ${lastFour(code)}`;

test("sell cards, open the sale, look one up, block, adjust, check the balance", async ({
  page,
  browser,
}) => {
  const stamp = String(Date.now());
  const api = apiOf(page, () => null);
  const batch = await api.post<{ codes: string[] }>("/gift-cards/batches", {
    id: uuidv7(),
    count: 1,
    note: `E2E ${stamp}`,
  });
  const printed = batch.codes[0] ?? "";
  expect(printed).toMatch(CARD_NUMBER);

  await page.goto("/gift-cards/sell");
  await expect(page.getByRole("heading", { name: "Sell gift cards" })).toBeVisible();
  await page.getByRole("textbox", { name: "Amount to load" }).first().fill("500");

  await page.getByRole("button", { name: "Add a card" }).click();
  const second = page.getByRole("group", { name: "Card 2" });
  await second.getByRole("combobox", { name: "Card" }).click();
  await page.getByRole("option", { name: "Printed card" }).click();
  await second.getByRole("textbox", { name: "Card number" }).fill("1234");
  await page.getByRole("button", { name: "Take payment and load" }).click();
  await expect(second.getByText("Scan or type the 16-digit card number")).toBeVisible();
  await expect(second.getByText("Enter the amount to load")).toBeVisible();
  await second.getByRole("textbox", { name: "Amount to load" }).fill("300");
  await second
    .getByRole("textbox", { name: "Card number" })
    .fill(printed.replace(GROUP_OF_FOUR, "$1 "));
  await expect(page.getByText("৳800.00")).toBeVisible();

  await choose(page, "Paid by", "bKash");
  await page.getByRole("button", { name: "Take payment and load" }).click();
  await expect(page.getByText("Give the transaction or approval reference")).toBeVisible();
  await page.getByRole("textbox", { name: "Transaction or approval reference" }).fill(`BK${stamp}`);
  await page.getByRole("button", { name: "Take payment and load" }).click();

  await expect(page.getByRole("heading", { name: "Gift cards sold" })).toBeVisible();
  await expect(page.getByText("Shown only now")).toBeVisible();
  const numbers = page.getByRole("list", { name: "Card number" });
  const ecard = digitsOf(await numbers.textContent());
  expect(ecard).toMatch(CARD_NUMBER);

  // The sale document: both cards, masked.
  await page.getByRole("link", { name: "Open the sale" }).click();
  await expect(page.getByRole("heading", { name: "Gift cards sold" })).toBeVisible();
  await expect(page.getByText(masked(ecard))).toBeVisible();
  await expect(page.getByText(masked(printed))).toBeVisible();
  await expect(page.getByText(`BK${stamp}`)).toBeVisible();
  await expect(page.getByText(ecard)).toHaveCount(0);

  // Lookup by the full number opens the card.
  await page.goto("/gift-cards");
  await page.getByRole("textbox", { name: "Card number" }).fill("42");
  await page.getByRole("button", { name: "Open card" }).click();
  await expect(page.getByText("A gift card number has 16 digits")).toBeVisible();
  await page.getByRole("textbox", { name: "Card number" }).fill(ecard);
  await page.getByRole("button", { name: "Open card" }).click();
  await page.waitForURL(CARD_PAGE);
  await expect(page.getByText("Loaded (sold or issued)")).toBeVisible();
  await expect(page.getByText("৳500.00").first()).toBeVisible();

  // Block, then unblock, each with a reason.
  await headerAction(page, "Block card");
  const confirm = page.getByRole("dialog");
  await confirm.getByRole("textbox").fill("Reported lost");
  await confirm.getByRole("button", { name: "Block card" }).click();
  await expect(page.getByText("Card blocked")).toBeVisible();
  await expect(page.getByText("Blocked", { exact: true }).first()).toBeVisible();
  await headerAction(page, "Unblock card");
  await confirm.getByRole("textbox").fill("Found by the customer");
  await confirm.getByRole("button", { name: "Unblock card" }).click();
  await expect(page.getByText("Card unblocked")).toBeVisible();

  // A correction by hand.
  await headerAction(page, "Adjust balance");
  const adjust = page.getByRole("dialog");
  await choose(page, "Change", "Take off the balance");
  await adjust.getByRole("textbox", { name: "Amount" }).fill("100");
  await adjust.getByRole("button", { name: "Adjust balance" }).click();
  await expect(adjust.getByRole("textbox", { name: "Reason" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await adjust.getByRole("textbox", { name: "Reason" }).fill("Keyed twice");
  await adjust.getByRole("button", { name: "Adjust balance" }).click();
  await expect(page.getByText("Card balance adjusted")).toBeVisible();
  await expect(page.getByText("Adjusted by hand")).toBeVisible();
  await expect(page.getByText("৳400.00").first()).toBeVisible();

  // The list filters by the last four digits.
  await page.goto("/gift-cards");
  await page.getByRole("searchbox").first().fill(lastFour(ecard));
  await expect(page.getByText(masked(ecard)).filter({ visible: true }).first()).toBeVisible();

  // The card holder's own balance check, with no session.
  const visitor = await browser.newContext();
  try {
    const publicPage = await visitor.newPage();
    await publicPage.goto(new URL("/gift-card-balance", page.url()).toString());
    await publicPage.getByRole("textbox", { name: "Card number" }).fill("0000 0000 0000 0000");
    await publicPage.getByRole("button", { name: "Check balance" }).click();
    await expect(publicPage.getByText("No card has this number")).toBeVisible();
    await publicPage.getByRole("textbox", { name: "Card number" }).fill(ecard);
    await publicPage.getByRole("button", { name: "Check balance" }).click();
    await expect(publicPage.getByText("৳400.00")).toBeVisible();
    await expect(publicPage.getByText("Active", { exact: true })).toBeVisible();
  } finally {
    await visitor.close();
  }
});

test("printed batch and complimentary card from the list", async ({ page }) => {
  await page.goto("/gift-cards");
  await expect(page.getByRole("heading", { name: "Gift cards" })).toBeVisible();

  await headerAction(page, "Make printed cards");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("spinbutton", { name: "How many cards" }).fill("0");
  await dialog.getByRole("button", { name: "Make numbers" }).click();
  await expect(dialog.getByText("Make between 1 and 1,000 cards")).toBeVisible();
  await dialog.getByRole("spinbutton", { name: "How many cards" }).fill(String(BATCH_COUNT));
  await dialog.getByRole("button", { name: "Make numbers" }).click();
  await expect(dialog.getByText("3 card numbers made")).toBeVisible();
  await expect(
    dialog.getByRole("list", { name: "Card numbers" }).getByRole("listitem"),
  ).toHaveCount(BATCH_COUNT);
  await expect(dialog.getByRole("button", { name: "Download CSV" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();

  await headerAction(page, "Give a complimentary card");
  const free = page.getByRole("dialog");
  await free.getByRole("button", { name: "Issue card" }).click();
  await expect(free.getByRole("textbox", { name: "Amount" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await free.getByRole("textbox", { name: "Amount" }).fill("250");
  await free.getByRole("textbox", { name: "Reason" }).fill("Apology for a late delivery");
  await free.getByRole("button", { name: "Issue card" }).click();
  await expect(free.getByText("Complimentary card issued")).toBeVisible();
  const code = digitsOf(await free.getByRole("list", { name: "Card number" }).textContent());
  expect(code).toMatch(CARD_NUMBER);
  await free.getByRole("link", { name: "Open the document" }).click();
  await expect(page.getByRole("heading", { name: "Complimentary gift card" })).toBeVisible();
  await expect(page.getByText("Apology for a late delivery", { exact: true })).toBeVisible();
  await expect(page.getByText("Not paid (complimentary)")).toBeVisible();
});

test("customer wallet: top-up, cashback, pay-out and the limit", async ({ page }) => {
  const stamp = String(Date.now());
  const api = apiOf(page, () => null);
  const customer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E wallet ${stamp}`,
    phone: `018${stamp.slice(-PHONE_DIGITS)}`,
  });

  await page.goto(`/customers/${customer.id}?tab=wallet`);
  await expect(page.getByText("Nothing in the wallet yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay out" })).toBeDisabled();

  await page.getByRole("button", { name: "Top up" }).click();
  const topup = page.getByRole("dialog");
  await topup.getByRole("textbox", { name: "Amount" }).fill("1000");
  await choose(page, "Paid by", "bKash");
  await topup.getByRole("button", { name: "Take payment and top up" }).click();
  await expect(topup.getByText("Give the transaction or approval reference")).toBeVisible();
  await topup
    .getByRole("textbox", { name: "Transaction or approval reference" })
    .fill(`TU${stamp}`);
  await topup.getByRole("button", { name: "Take payment and top up" }).click();
  await page.waitForURL(WALLET_DOCUMENT);
  await expect(page.getByRole("heading", { name: "Wallet top-up" })).toBeVisible();
  await expect(page.getByText(`TU${stamp}`)).toBeVisible();

  await page.getByRole("link", { name: customer.name }).first().click();
  await page.waitForURL(WALLET_TAB);
  await expect(page.getByRole("link", { name: "Wallet top-up" })).toBeVisible();
  await expect(page.getByText("৳1,000.00").first()).toBeVisible();

  await page.getByRole("button", { name: "Cashback or correction" }).click();
  const cashback = page.getByRole("dialog");
  await cashback.getByRole("textbox", { name: "Amount" }).fill("50");
  await cashback.getByRole("textbox", { name: "Reason" }).fill("Eid offer");
  await cashback.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Cashback added")).toBeVisible();
  await expect(page.getByText("৳1,050.00").first()).toBeVisible();

  // Over the limit is refused by the API with its message.
  await page.getByRole("button", { name: "Top up" }).click();
  const over = page.getByRole("dialog");
  await over.getByRole("textbox", { name: "Amount" }).fill("60000");
  await choose(page, "Paid by", "bKash");
  await over.getByRole("textbox", { name: "Transaction or approval reference" }).fill(`X${stamp}`);
  await over.getByRole("button", { name: "Take payment and top up" }).click();
  await expect(over.getByRole("alert")).toBeVisible();
  await over.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: "Pay out" }).click();
  const payout = page.getByRole("dialog");
  await payout.getByRole("textbox", { name: "Amount" }).fill("200");
  await choose(page, "Paid out by", "bKash");
  await payout
    .getByRole("textbox", { name: "Transaction or approval reference" })
    .fill(`PO${stamp}`);
  await payout.getByRole("button", { name: "Pay out" }).click();
  await expect(payout.getByRole("textbox", { name: "Reason" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await payout.getByRole("textbox", { name: "Reason" }).fill("Moving away");
  await payout.getByRole("button", { name: "Pay out" }).click();
  await page.waitForURL(WALLET_DOCUMENT);
  await expect(page.getByRole("heading", { name: "Wallet pay-out" })).toBeVisible();
  await expect(page.getByText("Moving away", { exact: true })).toBeVisible();
  await expect(page.getByText("৳850.00")).toBeVisible();
});
