import { expect, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";

/**
 * AUTH-16 (D-188): a selling-price change waits for a second person. The owner asks; the owner
 * cannot approve their own request; a manager approves one and rejects the next with a reason.
 */

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const APPROVED_PAISA = 5500;
const CHECKER_PERMISSIONS = ["product.view", "product.price.approve"] as const;

interface ProductRow {
  id: string;
  variants: { id: string; pricePaisa: number }[];
}

test.beforeEach(() => requirePassword());

test("a price change waits for someone else, who approves or rejects it", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await signIn(page);
  const { api, branchId, name } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  await api.put("/settings/sales.priceChangeApproval", { value: true });
  const [product] = await api.get<ProductRow[]>(
    `/products?q=${encodeURIComponent(name)}&pageSize=1`,
  );
  if (!product) throw new Error("The product was not made");
  const priceNow = async () =>
    (await api.get<ProductRow>(`/products/${product.id}`)).variants[0]?.pricePaisa;

  const ask = async (taka: string, reason: string) => {
    await page.goto(`/products/${product.id}?tab=prices`);
    await page.getByRole("button", { name: "Change price" }).click({ timeout: FIRST_LOAD_MS });
    const dialog = page.getByRole("dialog", { name: "Change the selling price" });
    await dialog.locator("#price-new").fill(taka);
    await dialog.locator("#price-reason").fill(reason);
    await dialog.getByRole("button", { name: "Change price" }).click();
    await expect(page.getByText(/^Sent for approval/)).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(dialog).toBeHidden();
  };

  // The owner asks; the price does not move, and the owner can only withdraw it.
  await ask("55", "E2E competitor price");
  await expect(page.getByText("A price change waits for approval")).toBeVisible();
  const history = page.getByRole("table", { name: "Price history" });
  await expect(history.getByText("Waiting for approval")).toBeVisible();
  await expect(history.getByRole("button", { name: /^Cancel / })).toBeVisible();
  await expect(history.getByRole("button", { name: /^Approve / })).toHaveCount(0);
  expect(await priceNow()).toBe(6000);

  // A manager approves it from the queue.
  const manager = await staffMember(browser, page, branchId, {
    roleKey: `e2e-price-checker-${uuidv7()}`,
    permissions: CHECKER_PERMISSIONS,
    label: "Checker",
  });
  const queue = manager.page;
  await queue.goto("/products/price-changes?status=pending_approval");
  await expect(queue.getByRole("heading", { name: "Price changes" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await queue.getByRole("button", { name: `Approve ${name}, All branches` }).click();
  const approve = queue.getByRole("dialog", { name: "Approve this price change?" });
  await expect(approve).toContainText("৳55.00");
  await approve.getByRole("button", { name: "Approve" }).click();
  await expect(approve).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(queue.getByRole("button", { name: `Approve ${name}, All branches` })).toHaveCount(0);
  expect(await priceNow()).toBe(APPROVED_PAISA);

  // The next request is rejected with a reason the owner sees.
  await ask("50", "E2E deeper cut");
  await queue.reload();
  await queue.getByRole("button", { name: `Reject ${name}, All branches` }).click();
  const reject = queue.getByRole("dialog", { name: "Reject this price change?" });
  await reject.locator("#confirm-reason").fill("Below our margin floor");
  await reject.getByRole("button", { name: "Reject" }).click();
  await expect(reject).toBeHidden({ timeout: ROUND_TRIP_MS });
  expect(await priceNow()).toBe(APPROVED_PAISA);

  await page.reload();
  await expect(
    history.getByText(`Rejected by ${manager.name}: Below our margin floor`),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(history.getByText(`Approved by ${manager.name}`)).toBeVisible();
  await expect(page.getByText("A price change waits for approval")).toHaveCount(0);
  await queue.context().close();
});
