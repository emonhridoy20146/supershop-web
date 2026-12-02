import { expect, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 5.10: an online order from taking it to the door (ONL-05…08). A phone order for home
 * delivery is placed, confirmed, picked, packed (which makes the sale), given to a rider, sent out
 * and delivered with the cash collected. The customer's own checkout needs the SMS sign-in code,
 * so the order is taken by phone here; the storefront spec covers the shopper's side.
 */
test("an online order is picked, packed, sent out and delivered with cash", async ({ page }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const { api, name, barcode, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");

  // The branch takes online orders and delivers to the test area.
  const area = `E2E area ${Date.now()}`;
  await api.put(`/settings/online.enabled`, { value: true, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: 3000,
    minOrderPaisa: 0,
  });

  // Taken by phone for a new caller.
  await page.goto("/online-orders/new");
  await expect(page.getByRole("heading", { name: "Phone order" })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Mobile number").fill(`01788${String(Date.now()).slice(-6)}`);
  await page.getByLabel("Name", { exact: true }).fill("E2E Caller");
  await page.locator("#order-add").click();
  await page.keyboard.type(barcode);
  await page.getByRole("option", { name: new RegExp(name) }).click();
  await expect(page.getByRole("list", { name: "Order lines" })).toContainText(name);
  await page.getByLabel("House and road").fill("House 7, Road 2");
  await page.getByLabel("Area").fill(area);
  // A branch with delivery times needs one chosen; take the first open one.
  await page.locator("#order-slot").click();
  const slots = page.getByRole("option").filter({ hasNotText: "As soon as ready" });
  if ((await slots.count()) > 0) await slots.first().click();
  else await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Place the order" }).click();
  await expect(page).toHaveURL(/\/online-orders\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const heading = page.getByRole("heading", { name: /^Order ORD-/ });
  await expect(heading).toBeVisible();
  const number = ((await heading.textContent()) ?? "").replace(/^Order /, "");

  const step = (label: string) =>
    page.getByRole("button", { name: label, exact: true }).first().click();
  const status = (text: string) =>
    expect(page.getByRole("main").getByText(text, { exact: true }).first()).toBeVisible();

  await step("Confirm");
  await status("Confirmed");
  await step("Start picking");
  await expect(page.getByRole("heading", { name: "Pick the order" })).toBeVisible();

  // Picked in full: one piece of the one line.
  await page.getByLabel("Taken").fill("1");
  await page.getByRole("button", { name: "Save picking" }).last().click();
  await expect(page.getByText("Picking saved")).toBeVisible();
  await page.getByRole("button", { name: "Pack (makes the sale)" }).last().click();
  await expect(page.getByText(/^Packed; sale \S+ made$/)).toBeVisible();
  await status("Packed");

  // The owner may deliver, so the owner is the rider here.
  await step("Assign a rider");
  const dialog = page.getByRole("dialog");
  await dialog.locator("#rider").click();
  await page.getByRole("option").first().click();
  await dialog.getByRole("button", { name: "Assign" }).click();
  await expect(dialog).toBeHidden();
  await step("Out for delivery");
  await status("Out for delivery");

  // ৳60 for the soap and ৳30 delivery, collected in cash; a wrong amount is refused first.
  await step("Mark delivered");
  await page.getByLabel("Cash taken").fill("80");
  await dialog.getByRole("button", { name: "Delivered" }).click();
  await expect(dialog).toContainText("৳90.00");
  await page.getByLabel("Cash taken").fill("90");
  await dialog.getByRole("button", { name: "Delivered" }).click();
  await expect(dialog).toBeHidden();
  await status("Delivered");

  // The board lists it among the delivered orders.
  await page.goto("/online-orders?status=delivered");
  await expect(page.getByText(number).filter({ visible: true }).first()).toBeVisible({
    timeout: 30_000,
  });
});
