import { expect, test, type Page } from "@playwright/test";
import type {
  ConsumerCaseDetailDto,
  StatutoryComplaintReportDto,
  TicketDetailDto,
  TicketDto,
} from "@supershop/shared";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E18 web (SVC-06…07, D-219): consumer-rights deadlines.
 * 1. A complaint by e-mail is an online complaint: it carries the legal reply clock, shows in the
 *    "waiting for a legal reply" queue, cannot be resolved before a reply, and counts in the
 *    online complaints report once answered in time.
 * 2. A DNCRP notice is logged as a consumer case, gets its reply and a hearing, is decided with a
 *    fine (the complainant's quarter worked out) and the payment is recorded.
 * (SVC-08 recall notices run in `service-desk`, where a recall is opened and closed.)
 */
test.skip(({ isMobile }) => isMobile, "Runs once; creates tickets and cases");
test.beforeEach(requirePassword);

const PHONE_DIGITS = 8;
/** Dhaka is UTC+6: six hours in milliseconds. */
const DHAKA_OFFSET_MS = 21_600_000;
const DATE_LENGTH = 10;
const FINE_TAKA = "20000";
const FINE_PAISA = 2_000_000;
const SHARE_PAISA = 500_000;

const dhakaToday = () => new Date(Date.now() + DHAKA_OFFSET_MS).toISOString().slice(0, DATE_LENGTH);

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

test("an online complaint is answered within the legal deadline before it is resolved", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now());
  const subject = `E2E online complaint ${stamp}`;
  const ticket = await api.post<TicketDto>("/tickets", {
    id: uuidv7(),
    branchId,
    customerId: null,
    contactName: "E2E e-mail shopper",
    contactPhone: `017${stamp.slice(-PHONE_DIGITS)}`,
    channel: "email",
    category: "product_quality",
    priority: "normal",
    subject,
    description: "The rice was full of stones.",
    saleId: null,
    orderId: null,
    variantId: null,
    batchNo: null,
    serialNo: null,
    assignedTo: null,
    fileIds: [],
  });
  expect(ticket.statutory).toMatchObject({ respondedAt: null, breached: false });

  // The legal queue lists it with its clock.
  await page.goto(`/service/tickets?queue=&statutory=due&q=${encodeURIComponent(stamp)}`);
  const row = page.getByRole("table").getByRole("row").filter({ hasText: subject });
  await expect(row).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(row.getByText("Legal reply due in")).toBeVisible();

  await page.goto(`/service/tickets/${ticket.id}`);
  await expect(page.getByText("Legal reply due in").first()).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("An online complaint: the law wants a reply")).toBeVisible();

  // It cannot be resolved before the customer has a reply.
  await headerAction(page, "Resolve");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Reply to the customer first")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Resolve" })).toBeDisabled();
  await page.keyboard.press("Escape");

  // An internal note does not stop the clock; a reply does.
  await choose(page, "Message", "Internal note (the customer does not see it)");
  await page.locator("#message-body").fill("Ask the supplier about this lot.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.locator("#message-body")).toHaveValue("", { timeout: ROUND_TRIP_MS });
  expect((await api.get<TicketDetailDto>(`/tickets/${ticket.id}`)).statutory?.respondedAt).toBe(
    null,
  );
  await choose(page, "Message", "Reply to the customer");
  await page.locator("#message-body").fill("We are sorry. A fresh bag is on its way.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Legal reply in time")).toBeVisible({ timeout: ROUND_TRIP_MS });

  await headerAction(page, "Resolve");
  await expect(dialog.getByText("Reply to the customer first")).toHaveCount(0);
  await dialog.getByRole("combobox", { name: "How it was resolved" }).click();
  await page.getByRole("option", { name: "Replaced", exact: true }).click();
  await dialog.getByRole("button", { name: "Resolve" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  const resolved = await api.get<TicketDetailDto>(`/tickets/${ticket.id}`);
  expect(resolved.status).toBe("resolved");
  expect(resolved.statutory).toMatchObject({ breached: false });
  expect(resolved.statutory?.respondedAt).not.toBeNull();

  // The online complaints report counts it as answered in time.
  const today = dhakaToday();
  const report = await api.get<StatutoryComplaintReportDto>(
    `/tickets/statutory-report?from=${today}&to=${today}`,
  );
  expect(report.answeredInTime).toBeGreaterThan(0);
  await page.goto(`/service/tickets/report?from=${today}&to=${today}`);
  await expect(
    page.getByRole("heading", { name: "Online complaints and the legal deadline" }),
  ).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("Answered in time", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText(`${report.answeredInTime} in time`).first()).toBeVisible();
});

test("a DNCRP notice is logged, answered, heard, fined and paid", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = String(Date.now());
  const referenceNo = `DNCRP/E2E/${stamp}`;
  const today = dhakaToday();

  await page.goto("/service/consumer-cases");
  await expect(page.getByRole("heading", { name: "Consumer cases", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "Log a case" }).first().click();
  await expect(page.getByRole("heading", { name: "Log a consumer case" })).toBeVisible();

  // The notice's number, the complainant and the allegation are asked for.
  await page.locator("#case-sections").fill("45, 44(1)");
  await page.getByRole("button", { name: "Log the case" }).click();
  await expect(page.getByText("Enter the case or notice number")).toBeVisible();
  await expect(page.getByText("Enter who complained")).toBeVisible();
  await expect(page.getByText("Say what the complaint alleges")).toBeVisible();

  await page.locator("#case-reference").fill(referenceNo);
  await page.locator("#case-respond-by").fill(today);
  await page.locator("#case-complainant").fill("E2E Karim");
  await page.locator("#case-allegation").fill("Sold a packet of biscuits past its expiry date.");
  await page.getByRole("button", { name: "Log the case" }).click();

  // https://regex101.com/?regex=%2Fservice%2Fconsumer-cases%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fservice%2Fconsumer-cases%2F019a0000-0000-7000-8000-000000000001
  // "/service/consumer-cases/019a…0001" matches; "/service/consumer-cases/new" does not.
  await expect(page).toHaveURL(/\/service\/consumer-cases\/[0-9a-f-]{36}$/, {
    timeout: ROUND_TRIP_MS,
  });
  const caseId = new URL(page.url()).pathname.split("/").pop() ?? "";
  await expect(page.getByRole("heading", { name: `Case ${referenceNo}` })).toBeVisible();
  await expect(page.getByText("Send the written reply to the authority")).toBeVisible();
  const logged = await api.get<ConsumerCaseDetailDto>(`/consumer-cases/${caseId}`);
  expect(logged).toMatchObject({
    authority: "dncrp",
    status: "received",
    respondBy: today,
    sections: ["45", "44(1)"],
  });

  // The reply, then a hearing with its date.
  await headerAction(page, "Add a step");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("combobox", { name: "Step", exact: true })).toHaveText(
    "Reply sent",
  );
  await dialog
    .locator("#step-note")
    .fill("Written reply delivered by hand with the batch records.");
  await dialog.getByRole("button", { name: "Save the step" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("Reply sent", { exact: true }).first()).toBeVisible();

  await headerAction(page, "Add a step");
  await expect(dialog.getByRole("combobox", { name: "Step", exact: true })).toHaveText(
    "Hearing set",
  );
  await dialog.locator("#step-note").fill("Hearing at the district office.");
  await dialog.getByRole("button", { name: "Save the step" }).click();
  await expect(dialog.getByText("Enter the hearing date")).toBeVisible();
  await dialog.locator("#step-hearing").fill(today);
  await dialog.getByRole("button", { name: "Save the step" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  const heard = await api.get<ConsumerCaseDetailDto>(`/consumer-cases/${caseId}`);
  expect(heard).toMatchObject({ status: "hearing", nextHearingOn: today });
  expect(heard.events.map((event) => event.kind)).toEqual([
    "received",
    "response_submitted",
    "hearing_scheduled",
  ]);

  // Fined: the complainant's quarter is worked out from the fine.
  await headerAction(page, "Record the decision");
  await choose(page, "How it ended", "Fined");
  await dialog.locator("#decision-note").fill("Fined under section 45.");
  await dialog.getByRole("button", { name: "Record the decision" }).click();
  await expect(dialog.getByText("Enter the fine")).toBeVisible();
  await dialog.locator("#decision-fine").fill(FINE_TAKA);
  await dialog.getByRole("button", { name: "Use a quarter" }).click();
  await expect(dialog.locator("#decision-share")).toHaveValue("5,000.00");
  await dialog.getByRole("button", { name: "Record the decision" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  const decided = await api.get<ConsumerCaseDetailDto>(`/consumer-cases/${caseId}`);
  expect(decided).toMatchObject({
    status: "penalised",
    finePaisa: FINE_PAISA,
    complainantSharePaisa: SHARE_PAISA,
    compensationPaisa: null,
  });

  // The payment, with its challan.
  await page.getByRole("tab", { name: "Decision and payment" }).click();
  await expect(page.getByText("Fined on", { exact: false }).first()).toBeVisible();
  await page
    .getByRole("tabpanel", { name: "Decision and payment" })
    .getByRole("button", { name: "Record payment" })
    .click();
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await expect(dialog.getByText("Enter the challan or receipt number")).toBeVisible();
  await dialog.locator("#payment-reference").fill(`CH-${stamp}`);
  await dialog.getByRole("button", { name: "Record payment" }).click();
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText(`CH-${stamp}`, { exact: true })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const paid = await api.get<ConsumerCaseDetailDto>(`/consumer-cases/${caseId}`);
  expect(paid).toMatchObject({ paidOn: today, paymentReference: `CH-${stamp}` });

  // Decided cases leave the open list and show under "Decided".
  await page.goto(`/service/consumer-cases?open=false&q=${encodeURIComponent(stamp)}`);
  await expect(page.getByRole("table").getByText(referenceNo)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
});
