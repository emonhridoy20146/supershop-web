import { expect, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";

/**
 * AUTH-16 part 2 (D-189): a product's VAT rate changes only when a VAT officer and a finance head,
 * two different people other than the one who asked, approve. A rejection keeps the rate.
 */

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const REDUCED_BP = 750;
const BASE = ["vat.view", "product.view"] as const;

interface ProductRow {
  id: string;
  vatRateBp: number;
}

test.beforeEach(() => requirePassword());

test("a VAT-rate change needs a VAT officer and a finance head", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const { api, branchId, name } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  await api.put("/settings/sales.vatRateApproval", { value: true });
  const [product] = await api.get<ProductRow[]>(
    `/products?q=${encodeURIComponent(name)}&pageSize=1`,
  );
  if (!product) throw new Error("The product was not made");
  const rateNow = async () => (await api.get<ProductRow>(`/products/${product.id}`)).vatRateBp;
  const startBp = product.vatRateBp;

  const ask = async (rate: string, reason: string) => {
    await page.goto(`/products/${product.id}?tab=details`);
    await expect(page.locator("#product-vatRate")).toHaveAttribute("readonly", "", {
      timeout: FIRST_LOAD_MS,
    });
    await page.getByRole("button", { name: "Request VAT change" }).click();
    const dialog = page.getByRole("dialog", { name: "Request a VAT change" });
    await dialog.locator("#vat-request-rate").fill(rate);
    await dialog.locator("#vat-request-reason").fill(reason);
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
    await expect(page.getByText(/waits for approval$/)).toBeVisible({ timeout: ROUND_TRIP_MS });
  };

  // The owner asks; nothing moves yet.
  await ask("7.5", "E2E SRO reduced rate");
  expect(await rateNow()).toBe(startBp);

  const officer = await staffMember(browser, page, branchId, {
    roleKey: `e2e-vat-officer-${uuidv7()}`,
    permissions: [...BASE, "vat_rate.approve_vat"],
    label: "VAT officer",
  });
  const head = await staffMember(browser, page, branchId, {
    roleKey: `e2e-finance-head-${uuidv7()}`,
    permissions: [...BASE, "vat_rate.approve_finance"],
    label: "Finance head",
  });

  // The VAT officer gives the first approval from the queue; one approval is not enough.
  const queue = officer.page;
  await queue.goto("/vat/rate-changes?status=pending");
  await expect(queue.getByRole("heading", { name: "VAT rate changes" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(queue.getByRole("button", { name: `Approve ${name} as Finance head` })).toHaveCount(
    0,
  );
  await queue.getByRole("button", { name: `Approve ${name} as VAT officer` }).click();
  await queue
    .getByRole("dialog", { name: "Approve as VAT officer?" })
    .getByRole("button", {
      name: "Approve",
    })
    .click();
  await expect(queue.getByText("1 of 2 approvals").first()).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(queue.getByRole("button", { name: `Approve ${name} as VAT officer` })).toHaveCount(
    0,
  );
  expect(await rateNow()).toBe(startBp);

  // The finance head opens the request and gives the second: the rate changes.
  await head.page.goto("/vat/rate-changes?status=pending");
  await head.page
    .getByRole("link", { name: `Open the request for ${name}` })
    .first()
    .click();
  await expect(head.page.getByRole("heading", { name })).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(head.page.getByRole("list", { name: "Approvals" })).toContainText(
    `Approved by ${officer.name}`,
  );
  await head.page.getByRole("button", { name: `Approve ${name} as Finance head` }).click();
  await head.page
    .getByRole("dialog", { name: "Approve as Finance head?" })
    .getByRole("button", { name: "Approve" })
    .click();
  await expect(head.page.getByText("Applied", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  expect(await rateNow()).toBe(REDUCED_BP);

  // The next request is rejected; the rate stays and the owner sees why.
  await ask("10", "E2E second change");
  await queue.reload();
  await queue.getByRole("button", { name: `Reject ${name}` }).click();
  const reject = queue.getByRole("dialog", { name: "Reject this VAT change?" });
  await reject.locator("#confirm-reason").fill("No SRO for this");
  await reject.getByRole("button", { name: "Reject" }).click();
  await expect(reject).toBeHidden({ timeout: ROUND_TRIP_MS });
  expect(await rateNow()).toBe(REDUCED_BP);

  await page.goto("/vat/rate-changes");
  await expect(page.getByText(`Rejected by ${officer.name}: No SRO for this`).first()).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.goto(`/products/${product.id}?tab=details`);
  await expect(page.getByRole("button", { name: "Request VAT change" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await queue.context().close();
  await head.page.context().close();
});
