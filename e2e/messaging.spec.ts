import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.5 web parts (INT-04, CUS-07, D-166): a customer's consent by purpose and channel with
 * its history, their messages tab, the messaging channels with a test message, the WhatsApp
 * template mapping and the unified message log.
 */
test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

test("consent, channel test, WhatsApp templates and the message log", async ({ page }) => {
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const customer = await api.post<{ id: string }>("/customers", {
    id: uuidv7(),
    name: `E2E consent ${stamp}`,
    phone: `018${String(stamp).slice(-8)}`,
  });

  // CUS-07: the grid starts from the defaults.
  await page.goto(`/customers/${customer.id}`);
  await page.getByRole("tab", { name: "Consent" }).click();
  await expect(page.getByText("Nothing recorded yet")).toBeVisible();
  await expect(
    page.getByText("Default", { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  // Give consent to offers on SMS, from a signed paper form.
  await page.getByRole("button", { name: "Record consent" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "On" }).click();
  await page.getByRole("option", { name: "SMS", exact: true }).click();
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(dialog.getByText("Say how the customer told you")).toBeVisible();
  await dialog.getByRole("combobox", { name: /How they told you/ }).click();
  await page.getByRole("option", { name: "Signed paper form" }).click();
  await dialog.getByLabel("Note").fill(`Form ${stamp}`);
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(
    page.getByText("Gave consent to offers and campaigns on SMS recorded"),
  ).toBeVisible();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByText("Gave consent to offers and campaigns on SMS")).toBeVisible();
  await expect(history.getByText(`Form ${stamp}`)).toBeVisible();

  // Withdraw it on every channel at the counter: the later record wins.
  await page.getByRole("button", { name: "Record consent" }).click();
  await dialog.getByRole("combobox", { name: "The customer" }).click();
  await page.getByRole("option", { name: "Withdraws consent" }).click();
  await dialog.getByRole("combobox", { name: /How they told you/ }).click();
  await page.getByRole("option", { name: "At the counter" }).click();
  await dialog.getByRole("button", { name: "Record" }).click();
  await expect(
    history.getByText("Withdrew consent to offers and campaigns on every channel"),
  ).toBeVisible();
  const consents = await api.get<{
    states: { purpose: string; channel: string; allowed: boolean }[];
  }>(`/consents?customerId=${customer.id}`);
  expect(
    consents.states.find((state) => state.purpose === "marketing" && state.channel === "sms")
      ?.allowed,
  ).toBe(false);

  // The customer's messages tab.
  await page.getByRole("tab", { name: "Messages" }).click();
  await expect(page.getByText("No messages to this customer yet")).toBeVisible();

  // INT-04: channels and a test SMS.
  await page.goto("/settings/messaging");
  const channels = page.getByRole("list", { name: "Channels" });
  await expect(channels.getByText("SMS", { exact: true })).toBeVisible();
  await expect(channels.getByText("WhatsApp", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Send a test", exact: true }).click();
  const test = page.getByRole("dialog");
  await test.getByRole("textbox", { name: /Mobile number/ }).fill(`017${String(stamp).slice(-8)}`);
  await test.getByRole("textbox", { name: /Text/ }).fill(`E2E channel test ${stamp}`);
  await test.getByRole("button", { name: "Send the test" }).click();
  await expect(test.getByText(/ by /).first()).toBeVisible();
  await test.getByRole("button", { name: "Close" }).first().click();

  // WhatsApp: map the first message to a Meta template, checked as Meta names them.
  const first = page.getByRole("button", { name: /^Edit / }).first();
  const label = ((await first.getAttribute("aria-label")) ?? "").replace("Edit ", "");
  await first.click();
  const wa = page.getByRole("dialog");
  await wa.getByRole("textbox", { name: /Template name at Meta/ }).fill("Order Update");
  await wa.getByRole("button", { name: "Save" }).click();
  await expect(wa.getByText(/a-z, 0-9/)).toBeVisible();
  await wa.getByRole("textbox", { name: /Template name at Meta/ }).fill(`e2e_${stamp}`);
  await wa.getByRole("textbox", { name: /Language code/ }).fill("en_US");
  await wa.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`${label} mapped to e2e_${stamp}`)).toBeVisible();
  await expect(page.getByText(`e2e_${stamp}`, { exact: true })).toBeVisible();

  // The test is in the unified log.
  await page.goto("/settings/messages");
  await expect(page.getByRole("heading", { name: "Message log" })).toBeVisible();
  await expect(
    page.getByText(`E2E channel test ${stamp}`).filter({ visible: true }).first(),
  ).toBeVisible();
});
