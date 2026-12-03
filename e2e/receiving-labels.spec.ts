import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E3, PUR-12 on the D-148 API: in a branch where every label must be checked and a bad
 * label blocks posting, a receipt is refused until its labels are checked; a short-dated pack
 * with the wrong BSTI number is shown as two problems and blocks posting; once the label is read
 * again correctly the receipt posts, and its label checks stay on the posted receipt.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const day = (offset: number) =>
  new Date(Date.now() + 6 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);

test("labels must be checked; a bad label blocks posting until it is read again", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const branchId = uuidv7();
  await owner.post("/branches", {
    id: branchId,
    code: `R${stamp.slice(-3)}`,
    name: `E2E labels ${stamp}`,
  });
  const api = apiOf(page, () => branchId);
  // Rules for this branch only, so nothing shared changes.
  await owner.put("/settings/purchasing.labelCheckRequired", { value: true, branchId });
  await owner.put("/settings/purchasing.labelNonCompliance", { value: "block", branchId });

  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const unit = units.find((entry) => entry.code === "pc") ?? units[0];
  const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  const [supplier] = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  if (!category || !supplier || !unit) throw new Error("Seed data is missing");
  const product = async (name: string, extra: object, mrpPaisa: number, pricePaisa: number) => {
    const variantId = uuidv7();
    await api.post("/products", {
      id: uuidv7(),
      name,
      categoryId: category.id,
      baseUnitId: unit.id,
      saleType: "piece",
      vatRateBp: 0,
      ...extra,
      variants: [{ id: variantId, name, pricePaisa, mrpPaisa, isDefault: true }],
    });
    return variantId;
  };
  const ghee = await product(
    `E2E ghee ${stamp}`,
    { trackExpiry: true, bstiLicenceNo: "BSTI-4321" },
    65_000,
    60_000,
  );
  const salt = await product(`E2E salt ${stamp}`, {}, 4_500, 4_200);
  const receipt = await api.post<{ id: string }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: supplier.id,
    lines: [
      { variantId: ghee, qtyMilli: 12_000, costPaisa: 50_000, expiryDate: day(200) },
      { variantId: salt, qtyMilli: 40_000, costPaisa: 3_500 },
    ],
  });

  await page.goto(`/purchasing/receipts/${receipt.id}`);
  // Labels are required here: posting is refused until they are checked.
  await page.getByRole("button", { name: "Post receipt" }).click();
  const post = page.getByRole("dialog");
  await post.getByRole("button", { name: "Post receipt" }).click();
  await expect(post.getByRole("alert")).toContainText("Check the label of line 1, 2 first");
  await post.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("tab", { name: /^Labels/ }).click();
  await expect(page.getByText("0 of 2 labels checked")).toBeVisible();
  const checks = page.getByRole("list", { name: "Label checks" });

  // Line 1: short-dated, with somebody else's BSTI number.
  await checks.getByRole("button", { name: "Check the label of line 1" }).click();
  const label = page.getByRole("dialog");
  await label.getByLabel("MRP").fill("650");
  await label.getByLabel(/^Expires on/).fill(day(10));
  await label.getByLabel("BSTI licence no.").fill("BSTI-9999");
  const live = label.getByRole("status");
  await expect(live).toContainText("2 problems with this label");
  await expect(live).toContainText("Expires too soon");
  await expect(live).toContainText("BSTI licence number differs from the product's");
  await label.getByRole("button", { name: "Save label check" }).click();
  await expect(page.getByText("Line 1: 2 label problems")).toBeVisible();
  const first = checks.getByRole("listitem").filter({ hasText: `E2E ghee ${stamp}` });
  await expect(first).toContainText("2 problems");

  // Line 2: fine.
  await checks.getByRole("button", { name: "Check the label of line 2" }).click();
  await page.getByRole("dialog").getByLabel("MRP").fill("45");
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "The label matches the product.",
  );
  await page.getByRole("dialog").getByRole("button", { name: "Save label check" }).click();
  await expect(page.getByText("Label of line 2 is OK")).toBeVisible();
  await expect(page.getByText("2 of 2 labels checked · 1 with problems")).toBeVisible();

  // A bad label blocks posting here.
  await page.getByRole("button", { name: "Post receipt" }).click();
  await post.getByRole("button", { name: "Post receipt" }).click();
  const problems = post.getByRole("list", { name: "Label problems" });
  await expect(problems).toContainText("Line 1");
  await expect(problems).toContainText("Expires too soon");
  await post.getByRole("button", { name: "Cancel" }).click();

  // Read again: a fresh pack with the right number.
  await checks.getByRole("button", { name: "Recheck the label of line 1" }).click();
  await label.getByLabel(/^Expires on/).fill(day(200));
  await label.getByLabel("BSTI licence no.").fill("bsti 4321");
  await expect(label.getByRole("status")).toContainText("The label matches the product.");
  await label.getByRole("button", { name: "Save label check" }).click();
  await expect(page.getByText("Label of line 1 is OK")).toBeVisible();

  await page.getByRole("button", { name: "Post receipt" }).click();
  await post.getByRole("button", { name: "Post receipt" }).click();
  await expect(page.getByText(/^Receipt GRN-.* posted$/)).toBeVisible();

  // The checks stay on the posted receipt, read-only.
  await page.getByRole("tab", { name: /^Labels/ }).click();
  await expect(checks.getByRole("listitem")).toHaveCount(2);
  await expect(checks.getByText("Label OK")).toHaveCount(2);
  await expect(checks.getByRole("button")).toHaveCount(0);
});
