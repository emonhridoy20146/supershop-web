import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.6 web part of 7.18 (MKT-03, MKT-04, MKT-08, MKT-09): a campaign written in the composer
 * with placeholders and a personal coupon, saved as a draft, launched, and its recipients; a
 * scheduled campaign cancelled; an automation switched on and off.
 */
test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

/** A header action is a button on wide screens and a menu item on phones. */
async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) await page.getByRole("button", { name: "More actions" }).click();
  await button
    .or(page.getByRole("menuitem", { name, exact: true }))
    .first()
    .click();
}

async function choose(page: Page, label: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option }).click();
}

test("campaign composer, launch, recipients and cancel", async ({ page }) => {
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const customer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E campaign member ${stamp}`,
    phone: `017${String(stamp).slice(-8)}`,
  });
  const segment = await api.post<{ id: string; name: string }>("/segments", {
    id: uuidv7(),
    name: `E2E campaign list ${stamp}`,
    isDynamic: false,
  });
  await api.post(`/segments/${segment.id}/members`, {
    action: "add",
    customerIds: [customer.id],
  });
  const promotion = await api.post<{ id: string; name: string }>("/promotions", {
    id: uuidv7(),
    name: `E2E campaign coupon ${stamp}`,
    config: { type: "percent", percentBp: 500 },
    startsAt: new Date(Date.now() - 60_000).toISOString(),
    appliesToAll: true,
    couponOnly: true,
  });

  // /marketing opens the first section.
  await page.goto("/marketing");
  await page.waitForURL(/\/marketing\/campaigns$/);
  await expect(page.getByRole("heading", { name: "Campaigns" })).toBeVisible();
  await page.getByRole("link", { name: "New campaign" }).click();

  const name = `E2E weekend offer ${stamp}`;
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText("Choose who receives it")).toBeVisible();
  await expect(page.getByText("Write the message", { exact: true })).toBeVisible();
  await choose(page, "Send to", new RegExp(segment.name));

  // A typo in a placeholder is caught as it is typed.
  const text = page.getByRole("textbox", { name: "Message" });
  await text.fill("Hi {nmae}");
  await expect(page.getByText("Unknown placeholder: {nmae}")).toBeVisible();
  await text.fill("Hi ");
  await page.getByRole("button", { name: "Insert the first name" }).click();
  await text.press("End");
  await text.pressSequentially(", 5% off this weekend.");
  const preview = page.getByRole("region", { name: "What a customer reads (sample values)" });
  await expect(preview.getByText("Hi Rahima, 5% off this weekend.")).toBeVisible();

  // MKT-08: a personal coupon needs {coupon} in the text.
  await choose(page, "Personal coupon", promotion.name);
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(
    page.getByText("Put {coupon} in the text so customers see their code"),
  ).toBeVisible();
  await text.press("End");
  await text.pressSequentially(" Code: ");
  await page.getByRole("button", { name: "Insert the personal coupon code" }).click();
  await expect(preview.getByText("Code: VIP-7KQ2M9XA")).toBeVisible();
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText(`${name} saved as a draft`)).toBeVisible();
  await page.waitForURL(/\/marketing\/campaigns\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Draft", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Message" }).click();
  await expect(
    page.getByText("Hi {name}, 5% off this weekend. Code: {coupon}", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(`${promotion.name} · valid 14 days`, { exact: true })).toBeVisible();

  // Launch: the segment is fixed and recipients are listed; consent is checked as each goes out.
  await page.getByRole("button", { name: "Launch", exact: true }).click();
  const confirm = page.getByRole("dialog");
  await expect(confirm.getByText(`The members of ${segment.name} are fixed now`)).toBeVisible();
  await confirm.getByRole("button", { name: "Launch" }).click();
  await expect(page.getByRole("button", { name: "Launch", exact: true })).toBeHidden();
  await page.getByRole("tab", { name: "Results" }).click();
  const recipients = page.getByRole("list", { name: "Recipients" });
  await expect(recipients.getByText(customer.name)).toBeVisible();
  // Consent is checked as each message goes out (every minute): waiting now, skipped later.
  const row = recipients.getByRole("listitem").filter({ hasText: customer.name });
  await expect(row.getByText(/^(Waiting|Skipped)$/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Results" }).getByText("Recipients")).toBeVisible();

  // A scheduled campaign can be cancelled before it starts.
  const later = await api.post<{ id: string; name: string }>("/campaigns", {
    id: uuidv7(),
    name: `E2E later ${stamp}`,
    segmentId: segment.id,
    channel: "sms",
    text: "Hello {name}",
    scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  await page.goto(`/marketing/campaigns/${later.id}`);
  await page.getByRole("button", { name: "Launch", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Launch" }).click();
  await expect(page.getByText(`${later.name}: scheduled`)).toBeVisible();
  await headerAction(page, "Cancel campaign");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel campaign" }).click();
  await expect(page.getByText(`${later.name}: cancelled`)).toBeVisible();

  // The list finds both (links on wide screens, cards that open the campaign on phones).
  await page.goto(`/marketing/campaigns?q=${stamp}`);
  await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByText(later.name, { exact: true }).filter({ visible: true }).click();
  await page.waitForURL(new RegExp(`/marketing/campaigns/${later.id}$`));

  await api.patch(`/segments/${segment.id}`, {
    name: segment.name,
    isDynamic: false,
    isActive: false,
  });
});

test("automation editor, switch on and off", async ({ page }) => {
  const stamp = Date.now();
  await page.goto("/marketing/automations");
  await expect(page.getByRole("heading", { name: "Automations" })).toBeVisible();
  await page.getByRole("link", { name: "New automation" }).click();
  const name = `E2E thank you ${stamp}`;
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await choose(page, "Event", "Days after a purchase");
  await expect(page.getByText("This many days after each purchase")).toBeVisible();
  await page.getByRole("spinbutton", { name: "Days" }).fill("3");
  await page.getByRole("textbox", { name: "Message" }).fill("Thank you {name}! See you soon.");
  await page.getByRole("switch", { name: "On" }).check();
  await page.getByRole("button", { name: "Create automation" }).click();
  await expect(page.getByText(`${name} saved and on`)).toBeVisible();
  await page.waitForURL(/\/marketing\/automations\/[0-9a-f-]{36}$/);
  await expect(page.getByText("3 days after each purchase")).toBeVisible();
  await expect(page.getByRole("region", { name: "Last 30 days" })).toBeVisible();

  await headerAction(page, "Switch off");
  await expect(page.getByText(`${name} is off`)).toBeVisible();

  // Edit: a trigger without timing hides the number.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await choose(page, "Event", "Customer's birthday");
  await expect(page.getByRole("spinbutton", { name: "Days" })).toBeHidden();
  await page.getByRole("button", { name: "Save automation" }).click();
  await expect(page.getByText(`${name} saved`)).toBeVisible();
  await expect(page.getByText("On the customer's birthday")).toBeVisible();
});
