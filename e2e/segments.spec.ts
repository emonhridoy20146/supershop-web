import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.6 web part of 7.18 (MKT-02, MKT-08, D-168): a rule-based segment built in the UI and
 * counted before saving, its members and rules, a fixed list kept by hand, personal coupons for
 * a segment, and a customer's date of birth.
 */
test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

test("segment builder, members, fixed lists and personal coupons", async ({ page }) => {
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const group = await api.post<{ id: string; name: string }>("/customer-groups", {
    id: uuidv7(),
    name: `E2E seg group ${stamp}`,
  });
  const member = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E seg member ${stamp}`,
    phone: `016${String(stamp).slice(-8)}`,
    groupId: group.id,
  });
  const promotion = await api.post<{ id: string; name: string; status: string }>("/promotions", {
    id: uuidv7(),
    name: `E2E seg coupon ${stamp}`,
    config: { type: "percent", percentBp: 500 },
    startsAt: new Date(Date.now() - 60_000).toISOString(),
    appliesToAll: true,
    couponOnly: true,
  });
  expect(promotion.status).toBe("running");

  // MKT-02: the builder checks before saving.
  await page.goto("/customers/segments");
  await expect(page.getByRole("heading", { name: "Segments" })).toBeVisible();
  await page.getByRole("link", { name: "New segment" }).click();
  const name = `E2E lapsed group ${stamp}`;
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Create segment" }).click();
  await expect(page.getByText("A dynamic segment needs at least one condition")).toBeVisible();

  // Customer group, then "not visited in 60 days (or never)".
  await page.getByRole("combobox", { name: "Add a condition" }).click();
  await page.getByRole("option", { name: "Customer group" }).click();
  await page.getByRole("button", { name: "Create segment" }).click();
  await expect(page.getByText("Choose at least one")).toBeVisible();
  await page.getByRole("checkbox", { name: group.name }).check();
  await page.getByRole("combobox", { name: "Add a condition" }).click();
  await page.getByRole("option", { name: "Last visit" }).click();
  const conditions = page.getByRole("list", { name: "Conditions" });
  await expect(conditions.getByText(`In ${group.name}`)).toBeVisible();
  await expect(conditions.getByText("Not visited in the last 60 days (or never)")).toBeVisible();

  // Count before saving.
  await page.getByRole("button", { name: "Count customers" }).click();
  const preview = page.getByRole("region", { name: "Who it picks" });
  await expect(preview.getByText(member.name)).toBeVisible();
  await expect(preview.getByText("1", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Create segment" }).click();
  await expect(page.getByText(`${name} saved · 1 customers`)).toBeVisible();
  await page.waitForURL(/\/customers\/segments\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("list", { name: "Members" }).getByText(member.name)).toBeVisible();
  await page.getByRole("tab", { name: "Rules" }).click();
  await expect(page.getByRole("list", { name: "Rules" }).getByText("All of:")).toBeVisible();

  // MKT-08: one personal coupon per member.
  const issue = page.getByRole("button", { name: "Issue personal coupons" });
  if (!(await issue.isVisible())) await page.getByRole("button", { name: "More actions" }).click();
  await page
    .getByRole("button", { name: "Issue personal coupons" })
    .or(page.getByRole("menuitem", { name: "Issue personal coupons" }))
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Issue coupons" }).click();
  await expect(dialog.getByText("Choose the promotion")).toBeVisible();
  await dialog.getByRole("combobox", { name: /Promotion/ }).click();
  await page.getByRole("option", { name: promotion.name }).click();
  await dialog.getByRole("textbox", { name: /Code prefix/ }).fill("e2");
  await dialog.getByLabel(/Valid until/).fill("2027-01-31T21:00");
  await dialog.getByRole("button", { name: "Issue coupons" }).click();
  await expect(dialog.getByText("1 coupons issued")).toBeVisible();
  // The same batch again reaches nobody new.
  await dialog.getByRole("button", { name: "Issue to new members" }).click();
  await expect(dialog.getByText("0 coupons issued")).toBeVisible();
  await expect(dialog.getByText("1 members already had one from this batch.")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();

  // A fixed list kept by hand.
  await page.goto("/customers/segments/new");
  const fixed = `E2E fixed ${stamp}`;
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(fixed);
  await page.getByRole("combobox", { name: "Kind" }).click();
  await page.getByRole("option", { name: /Fixed list/ }).click();
  await page.getByRole("button", { name: "Create segment" }).click();
  await page.waitForURL(/\/customers\/segments\/[0-9a-f-]{36}$/);
  await expect(page.getByText("No customers in this segment yet")).toBeVisible();
  await page.getByRole("combobox").filter({ hasText: "Search customers" }).click();
  await page.getByPlaceholder("Search…").fill(member.name);
  await page
    .getByRole("option", { name: new RegExp(member.name) })
    .first()
    .click();
  await expect(page.getByText(`${member.name} added`)).toBeVisible();
  const members = page.getByRole("list", { name: "Members" });
  await expect(members.getByText(member.name)).toBeVisible();
  await members.getByRole("button", { name: `Remove ${member.name}` }).click();
  await expect(page.getByText(`${member.name} removed`)).toBeVisible();
  await expect(page.getByText("No customers in this segment yet")).toBeVisible();

  // MKT-04: a date of birth on the customer.
  await page.goto(`/customers/${member.id}/edit`);
  // Wait for the loaded customer before typing, or the form resets what was typed.
  await expect(page.getByRole("textbox", { name: /^Name/ })).toHaveValue(member.name);
  await page.getByLabel(/Date of birth/).fill("1990-05-17");
  await page.getByRole("button", { name: "Save customer" }).click();
  await expect(page.getByText("Customer saved")).toBeVisible();
  const saved = await api.get<{ birthDate: string | null }>(`/customers/${member.id}`);
  expect(saved.birthDate).toBe("1990-05-17");
});
