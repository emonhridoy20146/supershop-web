import { expect, test, type Page } from "@playwright/test";
import type { RecallDto, TicketDetailDto, WalletDto, WarrantyServiceDto } from "@supershop/shared";
import {
  apiLogMark,
  apiOf,
  productWithStock,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
  askForCode,
} from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.23 / 7.18 / 7.19 web (SVC-01…05, D-182): the service desk.
 * 1. A walk-in's complaint becomes a ticket with SLA clocks; the desk replies (the first-reply
 *    clock stops), waits for the customer, and resolves it with a resolution code.
 * 2. From the customer page a ticket is opened for a registered customer and a goodwill wallet
 *    credit is posted from it; the wallet holds it.
 * 3. A sold serial-tracked fan is looked up, taken in under warranty, sent to the supplier,
 *    repaired and handed back.
 * 4. A recall blocks a product: the page shows the blocked stock; it cannot close until the
 *    authority and the public notices are recorded (SVC-08), then it is closed.
 * 5. A shopper asks for help from the web shop and sees the desk's reply, never its notes.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; creates tickets, jobs and recalls");
test.beforeEach(requirePassword);

const PHONE_DIGITS = 8;
const WALLET_CREDIT_PAISA = 15_000;
const UNITS_ON_HAND = 20_000;
const WARRANTY_TEST_MS = 180_000;
const BASE_36 = 36;
const WARRANTY_MONTHS = 12;
const ONE_UNIT = 1_000;
const FAN_PRICE_PAISA = 450_000;
const FAN_MRP_PAISA = 480_000;
const FAN_COST_PAISA = 350_000;
const OPENING_FLOAT_PAISA = 100_000;

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible();
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

const ticketIdOf = (page: Page) => new URL(page.url()).pathname.split("/").pop() ?? "";

// https://regex101.com/?regex=%2Fservice%2Ftickets%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fservice%2Ftickets%2F019a0000-0000-7000-8000-000000000001
// "/service/tickets/019a…0001" matches; "/service/tickets/new" does not.
// https://regex101.com/?regex=%2Fmy-account%24&testString=http%3A%2F%2Flocalhost%3A3100%2Fmy-account
// "http://localhost:3100/my-account" matches; "…/sign-in?next=%2Fmy-account" does not.
const MY_ACCOUNT = /\/my-account$/;

const TICKET_PAGE = /\/service\/tickets\/[0-9a-f-]{36}$/;

test("a walk-in's complaint is answered, waits for the customer and is resolved", async ({
  page,
}) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = String(Date.now());
  const subject = `E2E sour milk ${stamp}`;

  await page.goto("/service/tickets");
  await expect(page.getByRole("heading", { name: "Tickets", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "New ticket" }).first().click();
  await expect(page.getByRole("heading", { name: "New ticket" })).toBeVisible();

  // Only a subject: someone to reply to and a description are asked for.
  await page.locator("#ticket-subject").fill(subject);
  await page.getByRole("button", { name: "Open ticket" }).click();
  await expect(
    page.getByText("Choose the customer or give a name or phone number to reply to"),
  ).toBeVisible();
  await expect(page.getByText("Describe the problem")).toBeVisible();

  await page.locator("#ticket-contact-name").fill("Rahim walk-in");
  await page.locator("#ticket-contact-phone").fill(`017${stamp.slice(-PHONE_DIGITS)}`);
  await choose(page, "Priority", "High");
  await page.locator("#ticket-description").fill("Bought yesterday, sour on opening.");
  await page.getByRole("button", { name: "Open ticket" }).click();
  await expect(page).toHaveURL(TICKET_PAGE, { timeout: ROUND_TRIP_MS });
  const id = ticketIdOf(page);

  const opened = await api.get<TicketDetailDto>(`/tickets/${id}`);
  expect(opened).toMatchObject({
    subject,
    priority: "high",
    status: "open",
    customer: null,
    contactName: "Rahim walk-in",
  });
  await expect(page.getByText("First reply due in")).toBeVisible();

  // A reply to the customer stops the first-reply clock; an internal note does not show to them.
  await page.locator("#message-body").fill("We are sorry. Please bring the pack back.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.locator("#message-body")).toHaveValue("", { timeout: ROUND_TRIP_MS });
  await expect(page.getByText("We are sorry. Please bring the pack back.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("First reply in time")).toBeVisible();
  await choose(page, "Message", "Internal note (the customer does not see it)");
  await page.locator("#message-body").fill("Check the cold room log for that day.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator("#message-body")).toHaveValue("", { timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Check the cold room log for that day.")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const replied = await api.get<TicketDetailDto>(`/tickets/${id}`);
  expect(replied.sla.firstRespondedAt).not.toBeNull();
  expect(replied.messages.map((message) => message.kind)).toEqual(["reply", "note"]);

  // Waiting for the customer pauses the resolution clock.
  await headerAction(page, "Wait for the customer");
  await expect(page.getByText("Paused while waiting for the customer")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // Resolve with a resolution code.
  await headerAction(page, "Resolve");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Resolve" }).click();
  await expect(dialog.getByText("Choose how it was resolved")).toBeVisible();
  await dialog.getByRole("combobox", { name: "How it was resolved" }).click();
  await page.getByRole("option", { name: "Replaced", exact: true }).click();
  await dialog.locator("#resolve-note").fill("Swapped the pack at the counter.");
  await dialog.getByRole("button", { name: "Resolve" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  const resolved = await api.get<TicketDetailDto>(`/tickets/${id}`);
  expect(resolved).toMatchObject({ status: "resolved", resolutionCode: "replaced" });

  // The ticket shows in the desk's resolved list.
  await page.goto(`/service/tickets?queue=&status=resolved&q=${encodeURIComponent(stamp)}`);
  await expect(page.getByText(subject).first()).toBeVisible({ timeout: ROUND_TRIP_MS });
});

test("a ticket from the customer page posts a goodwill wallet credit", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = String(Date.now());
  const customer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E service ${stamp}`,
    phone: `018${stamp.slice(-PHONE_DIGITS)}`,
  });

  await page.goto(`/customers/${customer.id}?tab=tickets`);
  await expect(page.getByText("No tickets for this customer").locator("visible=true")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "New ticket" }).click();
  await expect(page.getByRole("combobox", { name: "Customer" })).toContainText(customer.name, {
    timeout: ROUND_TRIP_MS,
  });
  await choose(page, "Category", "Delivery");
  await page.locator("#ticket-subject").fill(`Late delivery ${stamp}`);
  await page.locator("#ticket-description").fill("The order came two hours late.");
  await page.getByRole("button", { name: "Open ticket" }).click();
  await expect(page).toHaveURL(TICKET_PAGE, { timeout: ROUND_TRIP_MS });
  const id = ticketIdOf(page);

  await page.getByRole("tab", { name: "Actions" }).click();
  await page.getByRole("button", { name: "Add an action" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Amount" }).fill("150");
  await dialog.locator("#action-note").fill("Sorry for the late delivery");
  await dialog.getByRole("button", { name: "Add action" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Sorry for the late delivery")).toBeVisible();

  const ticket = await api.get<TicketDetailDto>(`/tickets/${id}`);
  expect(ticket.actions).toMatchObject([
    { type: "wallet_credit", amountPaisa: WALLET_CREDIT_PAISA },
  ]);
  const wallet = await api.get<WalletDto>(`/wallets/${customer.id}`);
  expect(wallet.balancePaisa).toBe(WALLET_CREDIT_PAISA);

  // The customer page lists the ticket.
  await page.goto(`/customers/${customer.id}?tab=tickets`);
  await expect(page.getByText(`Late delivery ${stamp}`).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
});

test("a sold fan goes through warranty service and back to the customer", async ({ page }) => {
  test.setTimeout(WARRANTY_TEST_MS);
  await signIn(page);
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  const stamp = Date.now().toString(BASE_36).toUpperCase();
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  let [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  category ??= await api.post<{ id: string }>("/categories", {
    id: uuidv7(),
    name: `E2E electrics ${stamp}`,
  });
  let [supplier] = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  supplier ??= await api.post<{ id: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E electrics supplier ${stamp}`,
  });
  const name = `E2E fan ${stamp}`;
  const variantId = uuidv7();
  await api.post("/products", {
    id: uuidv7(),
    name,
    categoryId: category.id,
    baseUnitId: units.find((unit) => unit.code === "pc")?.id ?? units[0]?.id,
    saleType: "piece",
    vatRateBp: 0,
    trackSerial: true,
    warrantyMonths: WARRANTY_MONTHS,
    variants: [
      {
        id: variantId,
        name,
        pricePaisa: FAN_PRICE_PAISA,
        mrpPaisa: FAN_MRP_PAISA,
        isDefault: true,
        barcodes: [{ generate: true, isPrimary: true }],
      },
    ],
  });
  const serial = `FAN${stamp}`;
  const receipt = await api.post<{ id: string; lines: { id: string }[] }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier.id,
    lines: [{ variantId, qtyMilli: ONE_UNIT, costPaisa: FAN_COST_PAISA }],
  });
  await api.post(`/goods-receipts/${receipt.id}/post`, {
    acknowledgeWarnings: true,
    serials: [{ itemId: receipt.lines[0]?.id, serialNos: [serial] }],
  });
  const open = await api.get<{ id: string } | null>("/shifts/current");
  if (!open) {
    const terminals = await api.get<{ id: string; branch: { id: string } }[]>("/terminals");
    await api.post("/shifts", {
      id: uuidv7(),
      terminalId: terminals.find((row) => row.branch.id === branch)?.id,
      openingFloatPaisa: OPENING_FLOAT_PAISA,
    });
  }
  const buyer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E fan buyer ${stamp}`,
    phone: `019${String(Date.now()).slice(-PHONE_DIGITS)}`,
  });
  await api.post("/sales", {
    id: uuidv7(),
    customerId: buyer.id,
    lines: [{ id: uuidv7(), variantId, qtyMilli: ONE_UNIT, serialNos: [serial] }],
    payments: [{ method: "cash", amountPaisa: FAN_PRICE_PAISA }],
    expectedTotalPaisa: FAN_PRICE_PAISA,
  });

  // Look the unit up, then take it in.
  await page.goto("/service/warranty");
  await expect(page.getByRole("heading", { name: "Warranty service" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.locator("#check-serial").fill(serial.toLowerCase());
  await page.getByRole("button", { name: "Check" }).click();
  const found = page.getByRole("list", { name: "Units found" });
  await expect(found).toContainText(name, { timeout: ROUND_TRIP_MS });
  await expect(found).toContainText("Under warranty until");
  await expect(found).toContainText(buyer.name);
  await found.getByRole("link", { name: "Take in" }).click();

  await expect(page.getByRole("heading", { name: "Take in a unit" })).toBeVisible();
  await page
    .getByRole("list", { name: "Units found" })
    .getByRole("button", { name: "Choose" })
    .click();
  await page.locator("#job-fault").fill("Does not spin; hums.");
  await page.locator("#job-accessories").fill("Regulator");
  await page.getByRole("button", { name: "Take in" }).click();
  // https://regex101.com/?regex=%2Fservice%2Fwarranty%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fservice%2Fwarranty%2F019a0000-0000-7000-8000-000000000001
  // "/service/warranty/019a…0001" matches; "/service/warranty/new" does not.
  await expect(page).toHaveURL(/\/service\/warranty\/[0-9a-f-]{36}$/, { timeout: ROUND_TRIP_MS });
  const jobId = new URL(page.url()).pathname.split("/").pop() ?? "";
  const taken = await api.get<WarrantyServiceDto>(`/warranty-services/${jobId}`);
  expect(taken).toMatchObject({
    status: "received",
    underWarranty: true,
    chargePaisa: 0,
    customer: { id: buyer.id },
  });

  // To the supplier (the one it was bought from), back repaired, handed to the customer.
  const move = async (label: string) => {
    await headerAction(page, label);
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: label }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  };
  await move("Send to the supplier");
  await move("Mark repaired");
  await move("Hand back to the customer");
  const done = await api.get<WarrantyServiceDto>(`/warranty-services/${jobId}`);
  expect(done.status).toBe("returned_to_customer");
  expect(done.events.map((event) => event.status)).toEqual([
    "received",
    "sent_to_supplier",
    "repaired",
    "returned_to_customer",
  ]);
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.getByRole("list", { name: "History" }).getByRole("listitem")).toHaveCount(
    done.events.length,
  );
});

test("a recall blocks a product, shows its stock and is closed", async ({ page }) => {
  await signIn(page);
  const { api, name, variantId } = await productWithStock(page);

  await page.goto("/service/recalls/new");
  await expect(page.getByRole("heading", { name: "New recall" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.locator("#recall-reason").fill("The supplier found a faulty seal.");
  await page.getByRole("button", { name: "Open recall" }).click();
  await expect(page.getByText("Tell buyers what to do (sent in the notice)")).toBeVisible();
  await expect(page.getByText("Choose the product")).toBeVisible();

  await choose(page, "Severity", "Critical — risk to health or life");
  await page.locator("#recall-action").fill("Stop using it and bring it back for a refund.");
  await page.getByRole("combobox", { name: "Product 1" }).click();
  await page.getByPlaceholder("Search…").fill(name);
  await page.getByRole("option", { name }).first().click();
  await page.getByRole("button", { name: "Open recall" }).click();
  const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await confirm.getByRole("button", { name: "Open recall" }).click();

  // https://regex101.com/?regex=%2Fservice%2Frecalls%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fservice%2Frecalls%2F019a0000-0000-7000-8000-000000000001
  // "/service/recalls/019a…0001" matches; "/service/recalls/new" does not.
  await expect(page).toHaveURL(/\/service\/recalls\/[0-9a-f-]{36}$/, { timeout: ROUND_TRIP_MS });
  const recallId = new URL(page.url()).pathname.split("/").pop() ?? "";
  const recall = await api.get<RecallDto>(`/recalls/${recallId}`);
  expect(recall).toMatchObject({ status: "open", severity: "critical" });
  expect(recall.items).toMatchObject([{ variant: { id: variantId }, batchNo: null }]);
  expect(recall.items[0]?.onHand.reduce((sum, entry) => sum + entry.qtyMilli, 0)).toBe(
    UNITS_ON_HAND,
  );
  await expect(page.getByText("Blocked at every till", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "Blocked stock by branch" })).toContainText("20");

  // Nobody bought it yet.
  await page.getByRole("tab", { name: "Buyers" }).click();
  await expect(
    page.getByText("No sales included these products").locator("visible=true"),
  ).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // SVC-08: the authority is due a notice, and the recall cannot close before both notices.
  await expect(page.getByText("Tell the authority by").first()).toBeVisible();
  await headerAction(page, "Close recall");
  const close = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(close.getByText("Notices not recorded yet")).toBeVisible();
  await close.getByRole("textbox").fill("Stock returned to the supplier.");
  await close.getByRole("button", { name: "Close recall" }).click();
  await expect(
    page.getByText(
      "Record the notice to the authority and the public notice before closing the recall",
    ),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  expect((await api.get<RecallDto>(`/recalls/${recallId}`)).status).toBe("open");
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: /^Notices/ }).click();
  await page.getByRole("button", { name: "Record a notice" }).first().click();
  const notice = page.getByRole("dialog");
  await choose(page, "Authority", "Bangladesh Food Safety Authority");
  await choose(page, "How", "Letter");
  await notice
    .getByRole("textbox", { name: "Office or officer", exact: true })
    .fill("District food safety officer");
  await notice.getByRole("textbox", { name: "Reference", exact: true }).fill("BFSA/E2E/1");
  await notice
    .getByRole("textbox", { name: "What it said", exact: true })
    .fill("Faulty seal; the product is withdrawn from sale.");
  await notice.getByRole("button", { name: "Record the notice" }).click();
  await expect(page.getByText("Authority notice recorded")).toBeVisible({ timeout: ROUND_TRIP_MS });

  await page.getByRole("button", { name: "Record a notice" }).first().click();
  await expect(notice.getByRole("combobox", { name: "Notice", exact: true })).toHaveText(
    "Public notice",
  );
  await notice.getByRole("button", { name: "Record the notice" }).click();
  await expect(notice.getByText("Choose where the notice ran")).toBeVisible();
  await choose(page, "Where it ran", "Notice in the shops");
  await notice
    .getByRole("textbox", { name: "Publication or place", exact: true })
    .fill("Every branch's notice board");
  await notice
    .getByRole("textbox", { name: "What it said", exact: true })
    .fill("Do not use; bring it back for a refund.");
  await notice.getByRole("button", { name: "Record the notice" }).click();
  await expect(page.getByText("Public notice recorded")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByRole("list", { name: "Notices" }).getByRole("listitem")).toHaveCount(2);
  const told = await api.get<RecallDto>(`/recalls/${recallId}`);
  expect(told).toMatchObject({ authorityNotified: true, publicNoticeGiven: true });
  expect(told.disclosures).toMatchObject([
    { kind: "authority", authority: "bfsa", method: "letter", reference: "BFSA/E2E/1" },
    { kind: "public", channel: "in_store" },
  ]);

  await headerAction(page, "Close recall");
  await expect(close.getByText("Notices not recorded yet")).toHaveCount(0);
  await close.getByRole("textbox").fill("Stock returned to the supplier.");
  await close.getByRole("button", { name: "Close recall" }).click();
  await expect(page.getByText("Closed", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const closed = await api.get<RecallDto>(`/recalls/${recallId}`);
  expect(closed).toMatchObject({ status: "closed", closeNote: "Stock returned to the supplier." });
});

test("a shopper asks for help and reads the desk's reply", async ({ page, browser }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = String(Date.now());
  const subject = `E2E help ${stamp}`;
  const shopperContext = await browser.newContext();
  try {
    const shopper = await shopperContext.newPage();
    const phone = `0179${stamp.slice(-PHONE_DIGITS + 1)}`;
    await shopper.goto("/sign-in?next=%2Fmy-account");
    await shopper.getByLabel("Mobile number").fill(phone);
    const from = apiLogMark();
    await askForCode(shopper);
    await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
    await shopper.getByRole("button", { name: "Sign in" }).click();
    await expect(shopper).toHaveURL(MY_ACCOUNT, { timeout: ROUND_TRIP_MS });
    await expect(shopper.getByRole("heading", { name: "Help requests" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await shopper.getByRole("link", { name: "Ask for help" }).click();
    await expect(shopper.getByRole("heading", { name: "Ask for help" })).toBeVisible();
    await shopper.locator("#help-subject").fill(subject);
    await shopper.locator("#help-description").fill("The rice bag was torn.");
    await shopper.getByRole("button", { name: "Send request" }).click();
    // https://regex101.com/?regex=%2Fmy-account%2Frequests%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fmy-account%2Frequests%2F019a0000-0000-7000-8000-000000000001
    // "/my-account/requests/019a…0001" matches; "/my-account/requests/new" does not.
    await expect(shopper).toHaveURL(/\/my-account\/requests\/[0-9a-f-]{36}$/, {
      timeout: ROUND_TRIP_MS,
    });
    const id = new URL(shopper.url()).pathname.split("/").pop() ?? "";

    // The desk sees it as a web-shop ticket, adds a note and replies.
    const ticket = await api.get<TicketDetailDto>(`/tickets/${id}`);
    expect(ticket).toMatchObject({ subject, channel: "storefront", status: "open" });
    await page.goto(`/service/tickets/${id}`);
    await choose(page, "Message", "Internal note (the customer does not see it)");
    await page.locator("#message-body").fill(`Note only for staff ${stamp}`);
    await page.getByRole("button", { name: "Add note" }).click();
    await expect(page.locator("#message-body")).toHaveValue("", { timeout: ROUND_TRIP_MS });
    await expect(page.getByText(`Note only for staff ${stamp}`)).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await choose(page, "Message", "Reply to the customer");
    await page.locator("#message-body").fill("We will send a new bag today.");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.locator("#message-body")).toHaveValue("", { timeout: ROUND_TRIP_MS });
    await expect(page.getByText("We will send a new bag today.")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });

    await shopper.reload();
    const thread = shopper.getByRole("list", { name: "Messages" });
    await expect(thread).toContainText("We will send a new bag today.", { timeout: ROUND_TRIP_MS });
    await expect(thread).not.toContainText(`Note only for staff ${stamp}`);
    await shopper.locator("#help-reply").fill("Thank you.");
    await shopper.getByRole("button", { name: "Send", exact: true }).click();
    await expect(thread).toContainText("Thank you.", { timeout: ROUND_TRIP_MS });
  } finally {
    await shopperContext.close();
  }
});
