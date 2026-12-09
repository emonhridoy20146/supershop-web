import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E3, PUR-13 on the D-148 API, at a collection centre of its own: a farmer is onboarded
 * with only a mobile and an address; today's benchmark prices are set (grade prices follow the
 * default A 100 % · B 90 % · C 75 %); graded produce is received and becomes a posted goods
 * receipt; a product without a benchmark is flagged; two farmers are paid to their bKash wallets
 * in one payout, and the collections show as paid.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("farmer → benchmark → graded collection → bKash payout", async ({ page }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const digits = Date.now().toString().slice(-6);
  const centre = { id: uuidv7(), code: `F${stamp.slice(-3)}`, name: `E2E farm centre ${stamp}` };
  await owner.post("/branches", centre);
  const api = apiOf(page, () => centre.id);

  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const kg = units.find((unit) => unit.code === "kg");
  const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  if (!kg || !category) throw new Error("Seed data is missing");
  const produce = async (name: string) => {
    await api.post("/products", {
      id: uuidv7(),
      name,
      categoryId: category.id,
      baseUnitId: kg.id,
      saleType: "weight",
      vatRateBp: 0,
      variants: [{ id: uuidv7(), name, pricePaisa: 6_000, mrpPaisa: null, isDefault: true }],
    });
  };
  const tomato = `E2E tomato ${stamp}`;
  const brinjal = `E2E brinjal ${stamp}`;
  const okra = `E2E okra ${stamp}`;
  await produce(tomato);
  await produce(brinjal);
  await produce(okra);
  const wallet = await owner.post<{ id: string; name: string }>("/cash-accounts", {
    id: uuidv7(),
    type: "mfs",
    name: `E2E bKash ${stamp}`,
    branchId: centre.id,
    accountNo: `017${digits}00`,
    openingBalancePaisa: 5_000_000,
  });
  const second = await owner.post<{ id: string; name: string }>("/farmers", {
    id: uuidv7(),
    name: `Rahima ${stamp}`,
    phone: `01822${digits}`,
    address: "Puthia, Rajshahi",
    mfsProvider: "nagad",
  });

  // A farmer onboarded with only a mobile and an address.
  await page.goto("/purchasing/farm/farmers");
  await page.getByRole("button", { name: "Add a farmer" }).click();
  const add = page.getByRole("dialog");
  await add.getByRole("button", { name: "Add farmer" }).click();
  await expect(add.getByText("Enter the farmer's name")).toBeVisible();
  await add.locator("#farmer-name").fill(`Abul ${stamp}`);
  await add.locator("#farmer-phone").fill(`01711${digits}`);
  await add.locator("#farmer-address").fill("Village Baneshwar, Puthia, Rajshahi");
  await add.getByRole("button", { name: "Add farmer" }).click();
  await expect(page).toHaveURL(/\/purchasing\/farm\/farmers\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: `Abul ${stamp}` })).toBeVisible();
  await expect(page.getByText(/^bKash 01711/)).toBeVisible();

  // Today's benchmark prices at the centre.
  await page.goto("/purchasing/farm/prices");
  await page.getByRole("combobox", { name: /^Collection centre/ }).click();
  await page.getByRole("option", { name: `${centre.code} · ${centre.name}` }).click();
  await expect(page.getByText(/^No prices for .* yet$/)).toBeVisible();
  for (const [name, price] of [
    [tomato, "40"],
    [brinjal, "30"],
  ] as const) {
    await page.locator("#prices-add").click();
    await page.getByPlaceholder("Search…").fill(name);
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await page.getByLabel(`Benchmark of ${name}`).fill(price);
  }
  await page.getByRole("button", { name: "Save prices" }).click();
  await expect(page.getByText(/^2 prices set for /)).toBeVisible();
  const tomatoRow = page.getByRole("row").filter({ hasText: tomato });
  await expect(tomatoRow).toContainText("৳40.00");
  await expect(tomatoRow).toContainText("৳36.00");
  await expect(tomatoRow).toContainText("৳30.00");

  // Graded produce received from Abul; okra has no benchmark today.
  await page.goto("/purchasing/farm/collections/new");
  await page.getByRole("combobox", { name: /^Collection centre/ }).click();
  await page.getByRole("option", { name: `${centre.code} · ${centre.name}` }).click();
  await page.locator("#collection-farmer").click();
  await page.getByPlaceholder("Search…").fill(`Abul ${stamp}`);
  await page.getByRole("option", { name: new RegExp(`Abul ${stamp}`) }).click();
  const pick = async (line: number, name: string) => {
    await page.locator(`#collection-line-${line}-product`).click();
    await page.getByPlaceholder("Search…").fill(name);
    await page.getByRole("option", { name: new RegExp(name) }).click();
  };
  await pick(1, okra);
  await expect(page.getByText("No benchmark price today")).toBeVisible();
  await pick(1, tomato);
  await page.locator("#collection-line-1-qty").fill("50");
  await expect(page.getByText("৳2,000.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Add a product" }).click();
  await pick(2, brinjal);
  await page
    .getByRole("combobox", { name: /^Grade/ })
    .nth(1)
    .click();
  await page.getByRole("option", { name: "Grade C" }).click();
  await page.locator("#collection-line-2-qty").fill("20");
  // 20 kg × ৳22.50 (75 % of ৳30).
  await expect(page.getByText("৳450.00").first()).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Owed to the farmer" })).toContainText(
    "৳2,450.00",
  );
  await page.getByRole("button", { name: "Receive produce" }).click();
  await expect(page).toHaveURL(/\/purchasing\/farm\/collections\/[0-9a-f-]{36}$/, {
    timeout: 60_000,
  });
  const collectionUrl = page.url();
  await expect(page.getByText("Unpaid").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^GRN-/ })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: brinjal })).toContainText("৳22.50");

  // Rahima's collection, from the centre's phone.
  await api.post("/farm-collections", {
    id: uuidv7(),
    branchId: centre.id,
    farmerId: second.id,
    lines: [
      {
        variantId: (
          await api.get<{ variant: { id: string; name: string } }[]>(
            `/farm-benchmarks?branchId=${centre.id}`,
          )
        ).find((row) => row.variant.name === tomato)?.variant.id,
        grade: "B",
        qtyMilli: 10_000,
      },
    ],
  });

  // One payout to both wallets.
  await page.goto("/purchasing/farm/payouts/new");
  await page.getByRole("combobox", { name: /^Collection centre/ }).click();
  await page.getByRole("option", { name: `${centre.code} · ${centre.name}` }).click();
  await page.getByRole("combobox", { name: /^Paid from/ }).click();
  await page.getByRole("option", { name: new RegExp(wallet.name) }).click();
  await page.locator("#payout-reference").fill(`BULK-${stamp}`);
  const summary = page.getByRole("status").filter({ hasText: "2 farmers" });
  // ৳2,450 to Abul and 10 kg × ৳36 = ৳360 to Rahima.
  await expect(summary).toContainText("৳2,810.00");
  await page.getByRole("button", { name: "Pay farmers" }).click();
  await expect(page).toHaveURL(/\/purchasing\/farm\/payouts\/[0-9a-f-]{36}$/, {
    timeout: 60_000,
  });
  await expect(page.getByRole("heading", { name: `Farm payout BULK-${stamp}` })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: `Rahima ${stamp}` })).toContainText(
    "৳360.00",
  );
  await expect(page.getByRole("row").filter({ hasText: `Abul ${stamp}` })).toContainText(
    "৳2,450.00",
  );
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the list (CSV)" }).click();
  expect((await file).suggestedFilename()).toBe(`farm-payout-BULK-${stamp}.csv`);

  // The payout register lists the batch for matching with the wallet statement.
  await page.goto("/purchasing/farm/payouts");
  await expect(page.getByRole("row").filter({ hasText: `BULK-${stamp}` })).toContainText(
    "৳2,810.00",
  );

  await page.goto(collectionUrl);
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the payout" })).toBeVisible();

  // The centre's code sorts before MN: left active, it becomes the first branch of later specs.
  await owner.post(`/branches/${centre.id}/deactivate`, { reason: "End of the e2e test." });
});
