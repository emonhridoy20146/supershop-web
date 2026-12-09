import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E6 on the D-151 API (VAT-13): a bakery branch declares a cake on Mushak 4.3 — flour at
 * the branch's own cost with 2 % wastage, sugar at a typed cost, labour and profit — and sees the
 * declared price worked out as it types; the draft is recorded as submitted, printed, and the
 * price check flags the cake, which sells below its declared price; the declaration is cancelled.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

/** The company's code: "VC" and five characters of the time. */
const ENTITY_CODE_DIGITS = -5;
/** A 13-digit BIN from the clock (the d159 spec's 9-digit ones never collide with it). */
const BIN_DIGITS = -13;
const today = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

test("Mushak 4.3: live figures → draft → submitted → PDF → price check → cancelled", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  // Only a VAT-registered seller declares Mushak 4.3: the bakery belongs to a company of its own
  // that is, whatever the business profile says.
  const digits = Date.now().toString();
  const entity = await owner.post<{ id: string }>("/legal-entities", {
    id: uuidv7(),
    code: `VC${stamp.slice(ENTITY_CODE_DIGITS)}`,
    name: `E2E bakery company ${stamp}`,
    vatRegistered: true,
    bin: digits.slice(BIN_DIGITS),
  });
  const branch = { id: uuidv7(), code: `V${stamp.slice(-3)}`, name: `E2E bakery ${stamp}` };
  await owner.post("/branches", { ...branch, legalEntityId: entity.id });
  const api = apiOf(page, () => branch.id);
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const kg = units.find((unit) => unit.code === "kg");
  const pc = units.find((unit) => unit.code === "pc");
  const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  const [supplier] = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  if (!kg || !pc || !category || !supplier) throw new Error("Seed data is missing");
  const product = async (name: string, unitId: string, saleType: string, pricePaisa: number) => {
    const variantId = uuidv7();
    await api.post("/products", {
      id: uuidv7(),
      name,
      categoryId: category.id,
      baseUnitId: unitId,
      saleType,
      vatRateBp: 1500,
      variants: [{ id: variantId, name, pricePaisa, mrpPaisa: null, isDefault: true }],
    });
    return variantId;
  };
  const cake = `E2E cake ${stamp}`;
  const flour = `E2E flour ${stamp}`;
  const sugar = `E2E sugar ${stamp}`;
  // ৳30 with 15 % VAT in it: ৳26.09 without, below the price the recipe declares.
  await product(cake, pc.id, "piece", 3_000);
  const flourId = await product(flour, kg.id, "weight", 8_000);
  await product(sugar, kg.id, "weight", 15_000);
  // Flour bought in at the bakery: its average cost there is ৳60 a kilo.
  const receipt = await api.post<{ id: string }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier.id,
    lines: [{ variantId: flourId, qtyMilli: 50_000, costPaisa: 6_000 }],
  });
  await api.post(`/goods-receipts/${receipt.id}/post`, { acknowledgeWarnings: true });

  await page.goto("/vat/coefficients/new");
  await page.getByRole("combobox", { name: /^Produced at/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  const pick = async (id: string, name: string) => {
    await page.locator(`#${id}`).click();
    await page.getByPlaceholder("Search…").fill(name);
    await page.getByRole("option", { name: new RegExp(name) }).click();
  };
  await pick("coef-output", cake);
  await page.locator("#coef-batch").fill("100");
  await page.locator("#coef-from").fill(today());
  await pick("coef-input-1-product", flour);
  await page.locator("#coef-input-1-qty").fill("10");
  await page.locator("#coef-input-1-wastage").fill("2");
  await expect(page.getByText(/^Branch cost ৳60\.00/)).toBeVisible();
  await page.getByRole("button", { name: "Add an input" }).click();
  await pick("coef-input-2-product", sugar);
  await page.locator("#coef-input-2-qty").fill("5");
  await page.locator("#coef-input-2-cost").fill("120");
  await page.locator("#coef-add-1-amount").fill("1500");
  await page.locator("#coef-add-2-amount").fill("500");
  // 10.2 kg × ৳60 + 5 kg × ৳120 = ৳1,212 of inputs, ৳2,000 added: ৳32.12 a cake.
  const figures = page.getByRole("region", { name: "Declared figures" });
  await expect(figures).toContainText("৳1,212.00");
  await expect(figures).toContainText("৳3,212.00");
  await expect(figures).toContainText("৳32.12");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page).toHaveURL(/\/vat\/coefficients\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText("Draft").first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Declared figures" })).toContainText("৳32.12");

  // Lodged with the VAT office: in force, and printed in the Mushak 4.3 layout.
  await page.getByRole("button", { name: "Record as submitted" }).click();
  const submit = page.getByRole("dialog");
  await submit.locator("#coef-submitted-on").fill(today());
  await submit.locator("#coef-reference").fill(`VAT-${stamp}`);
  await submit.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText(`Declaration for ${cake} is in force`)).toBeVisible();
  await expect(page.getByText("In force").first()).toBeVisible();
  const pdf = page.waitForEvent("download");
  await page.getByRole("button", { name: "Mushak 4.3 (PDF)" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/);
  const declarationUrl = page.url();

  // The cake sells below what it declares.
  await page.goto("/vat/coefficients/price-check");
  await page.getByRole("combobox", { name: /^Branch/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  const row = page.getByRole("row").filter({ hasText: cake });
  await expect(row).toContainText("৳32.12");
  await expect(row).toContainText("Below");
  await expect(page.getByText(/item.? below the declared price/)).toBeVisible();

  // Cancelled with a reason.
  await page.goto(declarationUrl);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Cancel declaration" }).click();
  const cancel = page.getByRole("dialog");
  await cancel.locator("#coef-cancel-reason").fill("Recipe changed");
  await cancel.getByRole("button", { name: "Cancel it" }).click();
  await expect(page.getByText("Declaration cancelled")).toBeVisible();
  await expect(page.getByText("Recipe changed", { exact: true })).toBeVisible();
});
