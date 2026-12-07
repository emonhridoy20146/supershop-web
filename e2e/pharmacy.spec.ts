import { expect, test, type Page } from "@playwright/test";
import { apiOf, openCounter, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Tasks 7.X1 and 7.X2 web (D-161, D-162): a prescription-only medicine with a Bangla name is
 * added through the product form; its receipt is refused until the supplier's drug licence is
 * recorded; a pharmacist records a prescription; the counter will not take payment until the
 * prescription is on the bill, then sells against it; the prescription and the dispensing
 * register show the sale; the shelf label carries the Bangla name as a picture. The pharmacy is
 * switched on for the run and off again.
 */
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");

/** Whole-run budget: product, two receipt attempts, prescription, a counter sale, labels. */
const RUN_MS = 300_000;
/** Dhaka is six hours ahead of UTC; business dates are Dhaka dates. */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const LICENCE_YEARS = 2;
/** 30 capsules received, 10 prescribed, 1 sold (milli-units). */
const RECEIVED_MILLI = 30_000;
const COST_PAISA = 1000;

/** A Dhaka business date `years` from today (`YYYY-MM-DD`). */
function businessDate(years = 0): string {
  const now = new Date(Date.now() + DHAKA_OFFSET_MS);
  now.setUTCFullYear(now.getUTCFullYear() + years);
  return now.toISOString().slice(0, "YYYY-MM-DD".length);
}

/** Switches the pharmacy back off after the run, pass or fail. */
let switchOff: (() => Promise<unknown>) | null = null;
test.afterEach(async () => {
  await switchOff?.();
  switchOff = null;
});

async function choose(page: Page, label: string, option: string | RegExp) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option }).first().click();
}

test("medicine with Bangla name → licensed receipt → prescription → counter sale → register and label", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(Number(process.env.E2E_TIMEOUT ?? RUN_MS));
  await signIn(page);
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string; code: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  if (!branch) throw new Error("No branch");
  const branchId = branch;
  const stamp = Date.now().toString(36).toUpperCase();
  const today = businessDate();
  const inTwoYears = businessDate(LICENCE_YEARS);
  const [category] = await api.get<{ id: string }[]>("/categories?pageSize=1");
  if (!category) await api.post("/categories", { id: uuidv7(), name: `E2E medicines ${stamp}` });

  // D-161: the module is on at the branch and the branch holds a drug licence in force.
  await api.put("/settings/pharmacy.enabled", { value: true, branchId });
  const licences = await api.get<{ kind: string; branch: { id: string } | null }[]>(
    `/compliance/licences?kind=drug_licence&branchId=${branchId}&active=true&pageSize=10`,
  );
  if (!licences.some((licence) => licence.branch?.id === branchId))
    await api.post("/compliance/licences", {
      id: uuidv7(),
      kind: "drug_licence",
      title: "Drug licence (E2E)",
      number: `DL-${stamp}`,
      branchId,
      issuedOn: today,
      expiresOn: inTwoYears,
    });

  switchOff = () => api.put("/settings/pharmacy.enabled", { value: false, branchId });
  {
    await page.goto("/pharmacy");
    await expect(page.getByText("sells medicines")).toBeVisible();

    // 7.X1 + 7.X2: the product form takes the medicine details and the Bangla name.
    const name = `E2E Amoxicillin ${stamp}`;
    const nameBn = "অ্যামোক্সিসিলিন ৫০০";
    await page.goto("/products/new");
    await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
    await page.getByLabel("Bangla name").fill(nameBn);
    await page.getByRole("combobox", { name: "Category" }).click();
    await page.getByRole("option").first().click();
    await choose(page, "Stock unit", "(pc)");
    await page.getByRole("switch", { name: "This is a medicine" }).click();
    await expect(page.getByRole("switch", { name: "Track batches and expiry" })).toBeChecked();
    await page.getByRole("button", { name: "Add product" }).click();
    await expect(page.getByText("Choose the medicine class")).toBeVisible();
    await choose(page, "Class", "Prescription only (Rx)");
    await page.getByLabel("Generic name").fill("Amoxicillin");
    await page.getByLabel("Strength").fill("500 mg");
    await page.getByLabel("Dosage form").fill("Capsule");
    await page.getByLabel("Selling price").fill("15");
    await choose(page, "Barcode", "Make an in-house barcode");
    await page.getByRole("button", { name: "Add product" }).click();
    await page.waitForURL((url) => url.pathname.startsWith("/products/0"), { timeout: 30_000 });
    const productId = page.url().split("/").pop() ?? "";
    const product = await api.get<{
      nameBn: string | null;
      drug: { drugClass: string; genericName: string } | null;
      variants: { id: string; barcodes: { code: string }[] }[];
    }>(`/products/${productId}`);
    expect(product.nameBn).toBe(nameBn);
    expect(product.drug).toMatchObject({ drugClass: "prescription", genericName: "Amoxicillin" });
    const variantId = product.variants[0]?.id ?? "";
    const barcode = product.variants[0]?.barcodes[0]?.code ?? "";

    // Receiving refuses a supplier without a drug licence until it is recorded on its page.
    const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
      id: uuidv7(),
      name: `E2E Pharma ${stamp}`,
    });
    const receipt = await api.post<{ id: string }>("/goods-receipts", {
      id: uuidv7(),
      supplierId: supplier.id,
      lines: [
        {
          variantId,
          qtyMilli: RECEIVED_MILLI,
          costPaisa: COST_PAISA,
          batchNo: `B${stamp}`,
          expiryDate: inTwoYears,
        },
      ],
    });
    await page.goto(`/purchasing/receipts/${receipt.id}`);
    await page.getByRole("button", { name: "Post receipt" }).click();
    const post = page.getByRole("dialog");
    const acknowledge = post.getByLabel("I have checked these");
    if (await acknowledge.isVisible()) await acknowledge.check();
    await post.getByRole("button", { name: "Post receipt" }).click();
    await expect(post.getByText("drug licence is on file and in force")).toBeVisible();
    await post.getByRole("link", { name: supplier.name }).click();
    await page.waitForURL((url) => url.pathname === `/suppliers/${supplier.id}`);
    await page.getByLabel("Drug licence number").fill(`DGDA-W-${stamp}`);
    await page.getByLabel("Drug licence expires").fill(inTwoYears);
    await page.getByRole("button", { name: "Save supplier" }).click();
    await expect(page.getByText("Supplier saved")).toBeVisible();
    await page.goto(`/purchasing/receipts/${receipt.id}`);
    await page.getByRole("button", { name: "Post receipt" }).click();
    if (await acknowledge.isVisible()) await acknowledge.check();
    await post.getByRole("button", { name: "Post receipt" }).click();
    await expect(page.getByText(" posted")).toBeVisible();

    // A pharmacist records the prescription.
    const patient = `E2E Patient ${stamp}`;
    await page.goto("/pharmacy/prescriptions/new");
    await page.getByLabel("Patient name").fill(patient);
    await page.getByRole("button", { name: "Record prescription" }).click();
    await expect(page.getByText("Enter the BMDC registration number")).toBeVisible();
    await page.getByLabel("Age (years)").fill("34");
    await page.getByLabel("Doctor").fill("Dr. E2E Karim");
    await page.getByLabel("BMDC registration no.").fill(`A-${stamp}`);
    await page.getByRole("combobox", { name: "Medicines" }).click();
    await page.getByPlaceholder("Search or scan").fill(name);
    await page.getByRole("option", { name }).first().click();
    await page.getByLabel("Quantity of").fill("10");
    await page.getByRole("button", { name: "Record prescription" }).click();
    await expect(page.getByText(`Prescription for ${patient} recorded`)).toBeVisible();
    await expect(page.getByRole("heading", { name: `Prescription · ${patient}` })).toBeVisible();
    const prescriptionId = page.url().split("/").pop() ?? "";
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText("10");

    // The counter asks for the prescription before payment, then sells against it.
    const scan = await openCounter(page);
    await scan.fill(barcode);
    await scan.press("Enter");
    const lines = page.getByRole("listbox", { name: "Bill lines" });
    await expect(lines).toContainText("Rx");
    await page.keyboard.press("F12");
    const dialog = page.getByRole("dialog", { name: "Prescription" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Find a prescription").fill(patient);
    await dialog.getByRole("button", { name: "Search prescriptions" }).click();
    const row = dialog.getByRole("button", { name: patient });
    await expect(row).toContainText("Covers this bill");
    await row.click();
    await expect(page.getByText(`Prescription for ${patient} is on the bill`)).toBeVisible();
    await page.keyboard.press("F12");
    await page.getByRole("button", { name: "Exact" }).first().click();
    await page.getByRole("button", { name: "Complete sale" }).click();
    await expect(page.getByText(" complete")).toBeVisible();

    // The prescription has 9 left and the register lists the sale.
    await page.goto(`/pharmacy/prescriptions/${prescriptionId}`);
    await expect(page.getByRole("row").filter({ hasText: name })).toContainText("9");
    await page.getByRole("tab", { name: "Dispensed" }).click();
    await expect(page.getByRole("table", { name: "Dispensed on this prescription" })).toContainText(
      "Sold 1",
    );
    await page.goto("/pharmacy/register");
    await expect(page.getByRole("row").filter({ hasText: name }).first()).toContainText(patient);

    // 7.X2: the shelf label prints the Bangla name as a picture.
    await page.goto("/products/labels");
    await page.getByRole("combobox").filter({ hasText: "Search or scan" }).click();
    await page.getByPlaceholder("Search or scan").fill(name);
    await page.getByRole("option", { name }).first().click();
    const picture = page.getByRole("img", { name: nameBn }).first();
    await expect(picture).toBeVisible();
    expect(await picture.getAttribute("src")).toContain("data:image/png;base64,");
  }
});
