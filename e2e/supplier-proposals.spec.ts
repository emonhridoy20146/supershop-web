import { expect, test, type Page } from "@playwright/test";
import { apiOf, portalSignIn, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E7 part 3 on the D-152 API (SUP-13, SUP-16, SUP-17): a supplier proposes a new product
 * with a photo; a buyer adds it to the catalog from the proposal and approves it, so it becomes
 * the supplier's product; the supplier proposes a new cost for it, which the shop sees marked as
 * the supplier's; the receiving team books a delivery for the supplier at its dock, which the
 * supplier sees, and marks it arrived and unloaded.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** An EAN-13 with its check digit. */
function ean13(stem12: string): string {
  const sum = [...stem12].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0,
  );
  return `${stem12}${(10 - (sum % 10)) % 10}`;
}

async function portalFirstSignIn(portal: Page, phone: string, temporary: string) {
  await portal.goto("/supplier/login");
  await portalSignIn(portal, phone, temporary);
  await expect(portal).toHaveURL(/\/supplier\/change-password/, { timeout: 60_000 });
  const chosen = `Ledger-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal).not.toHaveURL(/change-password/, { timeout: 60_000 });
}

const tomorrow = () => new Date(Date.now() + 30 * 3_600_000).toISOString().slice(0, 10);

test("product proposal listed and approved; cost proposal; dock booking", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(360_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("No branch");
  const api = apiOf(page, () => branchId);
  const stamp = Date.now().toString(36).toUpperCase();
  const supplier = await api.post<{ id: string; name: string; code: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E Proposals Supplier ${stamp}`,
  });
  const phone = `01755${Date.now().toString().slice(-6)}`;
  const portalUser = await api.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: `E2E Sales ${stamp}`, phone },
  );
  if (!portalUser.temporaryPassword) throw new Error("No temporary password was made");
  const portal = await (await browser.newContext()).newPage();
  await portalFirstSignIn(portal, phone, portalUser.temporaryPassword);

  // SUP-13: the supplier proposes a product with its barcode, cost, MRP and a photo.
  const barcode = ean13(`2${Date.now().toString().slice(-11)}`);
  const name = `E2E Peanut butter ${stamp}`;
  await portal.goto("/supplier/product-proposals");
  await portal.getByRole("link", { name: "Propose a product" }).click();
  await portal.getByRole("button", { name: "Send the proposal" }).click();
  await expect(portal.getByText("Enter the product's name")).toBeVisible();
  await portal.locator("#proposal-name").fill(name);
  await portal.locator("#proposal-brand").fill("E2E Farms");
  await portal.locator("#proposal-packDescription").fill("340 g jar");
  await portal.locator("#proposal-barcode").fill(barcode);
  await portal.locator("#proposal-shelfLifeDays").fill("180");
  await portal.locator("#proposal-cost").fill("120");
  await portal.locator("#proposal-mrp").fill("150");
  await portal.locator('input[type="file"]').setInputFiles({
    name: "front.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(portal.getByRole("list", { name: "Photos added" })).toContainText("Photo 1");
  await portal.getByRole("button", { name: "Send the proposal" }).click();
  await expect(portal.getByRole("heading", { name })).toBeVisible();
  await expect(portal.getByText("Waiting for the shop")).toBeVisible();

  // The buyer adds it to the catalog from the proposal, then approves it against the new item.
  await page.goto("/purchasing/product-proposals");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByRole("img", { name: `${name}, photo 1` })).toBeVisible();
  await page.getByRole("link", { name: "Add to the catalog" }).click();
  await expect(page.getByText(/From E2E Proposals Supplier .*'s proposal/)).toBeVisible();
  await expect(page.locator("#product-name")).toHaveValue(name);
  await expect(page.locator("#product-shelfLifeDays")).toHaveValue("180");
  await page.locator("#product-categoryId").click();
  await page.getByRole("option").first().click();
  await page.locator("#product-baseUnitId").click();
  await page
    .getByRole("option", { name: /^pc\b|Piece/ })
    .first()
    .click();
  await page.locator("#product-pricePaisa").fill("145");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page).toHaveURL(/\/purchasing\/product-proposals\/[0-9a-f-]{36}\?approveWith=/, {
    timeout: 60_000,
  });
  const approve = page.getByRole("dialog");
  await expect(approve).toContainText("just added");
  await approve.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText(/^PP-\S+ approved$/)).toBeVisible();
  await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();

  await portal.reload();
  await expect(portal.getByText(/Listed as/)).toContainText(name);

  // SUP-17: the supplier proposes a new cost for it; the shop sees it as the supplier's.
  await portal.goto("/supplier/cost-proposals");
  await portal.getByRole("link", { name: "Propose new costs" }).click();
  await portal.getByRole("button", { name: "Send to the shop" }).click();
  await expect(portal.getByText("Enter a new cost for at least one product")).toBeVisible();
  await portal.locator("#cost-from").fill(tomorrow());
  await portal.locator("#cost-note").fill("Jar price up from the glass maker");
  await portal.getByRole("textbox", { name: `New cost of ${name}` }).fill("125");
  await expect(portal.getByText("1 product with a new cost")).toBeVisible();
  await portal.getByRole("button", { name: "Send to the shop" }).click();
  await expect(portal.getByText("Costs sent to the shop")).toBeVisible();
  await portal.goto("/supplier/cost-proposals");
  await portal.getByRole("list", { name: "Cost lists" }).getByRole("link").first().click();
  await expect(portal.getByText("Proposed by you")).toBeVisible();
  await expect(portal.getByRole("table", { name: "Costs" })).toContainText("৳125.00");
  await page.goto("/purchasing/price-lists");
  await expect(
    page.getByRole("row").filter({ hasText: supplier.name }).getByText("From the supplier"),
  ).toBeVisible();

  // SUP-16: the dock takes bookings at this branch for the test, and is put back afterwards.
  await api.put("/settings/purchasing.dock", {
    branchId,
    value: {
      enabled: true,
      docks: 1,
      slotMinutes: 60,
      opensAt: "09:00",
      closesAt: "17:00",
      closedWeekdays: [],
      bookAheadDays: 14,
    },
  });
  try {
    await page.goto("/purchasing/dock");
    await expect(page.getByText(/1 bay · 09:00–17:00 · 60-minute slots/)).toBeVisible();
    await page.getByRole("button", { name: "Book for a supplier" }).click();
    const book = page.getByRole("dialog");
    await book.locator("#dock-supplier").click();
    await page.getByPlaceholder("Search…").fill(supplier.name);
    await page.getByRole("option", { name: new RegExp(supplier.name) }).click();
    await book.locator("#dock-date").fill(tomorrow());
    const slot = book.getByRole("button", { name: /^\d\d:\d\d–\d\d:\d\d/ }).last();
    const time = ((await slot.textContent()) ?? "").slice(0, 11);
    await slot.click();
    await book.locator("#dock-vehicle").fill(`DHAKA-METRO-${stamp.slice(-4)}`);
    await book.getByRole("button", { name: "Book", exact: true }).click();
    await expect(page.getByText(/^DOCK-.* booked$|booked$/).first()).toBeVisible();
    await page.locator("#dock-day").fill(tomorrow());
    const appointment = page
      .getByRole("list", { name: "Appointments" })
      .getByRole("listitem")
      .filter({ hasText: supplier.name });
    await expect(appointment).toContainText(time);
    await expect(
      page.getByRole("list", { name: "Slots" }).getByRole("listitem").filter({ hasText: time }),
    ).toContainText("Full");

    await portal.goto("/supplier/delivery-slots");
    await expect(portal.getByRole("row").filter({ hasText: time })).toContainText("Booked");

    await appointment.getByRole("button", { name: "Arrived" }).click();
    await expect(appointment).toContainText("At the dock");
    await appointment.getByRole("button", { name: "Unloaded" }).click();
    await expect(appointment).toContainText("Unloaded");

    // The supplier books another slot that day from the portal; the full one is not offered.
    await portal.goto("/supplier/delivery-slots");
    await expect(portal.getByRole("list", { name: "Docks taking bookings" })).toContainText(
      "09:00–17:00",
    );
    await portal.getByRole("button", { name: "Book a slot" }).click();
    const own = portal.getByRole("dialog");
    const branchPicker = own.locator("#dock-branch");
    if ((await branchPicker.textContent())?.includes("Choose the branch")) {
      await branchPicker.click();
      await portal.getByRole("option").first().click();
    }
    await own.locator("#dock-date").fill(tomorrow());
    await expect(own.getByRole("button", { name: new RegExp(`^${time}`) })).toHaveCount(0);
    const first = own.getByRole("button", { name: /^\d\d:\d\d–\d\d:\d\d/ }).first();
    const ownTime = ((await first.textContent()) ?? "").slice(0, 11);
    await first.click();
    await own.locator("#dock-driver").fill("Abdul Karim");
    await own.getByRole("button", { name: "Book", exact: true }).click();
    await expect(portal.getByRole("row").filter({ hasText: ownTime })).toContainText("Booked");
  } finally {
    await api.delete(`/settings/purchasing.dock?branchId=${branchId}`);
  }
});
