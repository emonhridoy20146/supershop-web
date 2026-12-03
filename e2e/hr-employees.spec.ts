import { expect, test } from "@playwright/test";
import { requirePassword, signIn } from "./helpers";

/**
 * Task 6.22 on API 6.15 (HRM-01, HRM-02): a department and a designation are set up; an
 * employee paid by bank is added; their appointment letter is filed; a salary of ৳12,000 basic
 * + ৳6,000 house rent − ৳500 advance recovery comes to ৳17,500 net; they go on long leave.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

test("department → designation → employee → document → salary → status", async ({ page }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);

  await page.goto("/hr/departments");
  await page.getByRole("button", { name: "New department" }).click();
  await page.getByRole("dialog").locator("#lookup-name").fill(`Fresh ${stamp}`);
  await page.getByRole("dialog").getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("list", { name: "Departments" })).toContainText(`Fresh ${stamp}`);

  await page.goto("/hr/designations");
  await page.getByRole("button", { name: "New designation" }).click();
  await page.getByRole("dialog").locator("#lookup-name").fill(`Cashier ${stamp}`);
  await page.getByRole("dialog").locator("#lookup-grade").fill("G-3");
  await page.getByRole("dialog").getByRole("button", { name: "Add" }).click();
  const designation = page
    .getByRole("list", { name: "Designations" })
    .getByRole("listitem")
    .filter({ hasText: `Cashier ${stamp}` });
  await expect(designation).toContainText("Grade G-3");
  await expect(designation).toContainText("0 people");

  // HRM-01: the employee, paid into a bank account.
  await page.goto("/hr/employees/new");
  await page.locator("#employee-name").fill(`Rina Akter ${stamp}`);
  await page.locator("#employee-nidNo").fill("1990123456789");
  await page.locator("#employee-phone").fill("01712-345678");
  await page.locator("#employee-emergencyName").fill("Karim Uddin");
  await page.locator("#employee-emergencyRelation").fill("Father");
  await page.locator("#employee-emergencyPhone").fill("01812-345678");
  await page.getByRole("combobox", { name: /^Department/ }).click();
  await page.getByRole("option", { name: `Fresh ${stamp}` }).click();
  await page.getByRole("combobox", { name: /^Designation/ }).click();
  await page.getByRole("option", { name: `Cashier ${stamp} (G-3)` }).click();
  await page.getByRole("combobox", { name: /^Paid by/ }).click();
  await page.getByRole("option", { name: "Bank account" }).click();
  await page.getByRole("button", { name: "Add employee" }).click();
  await expect(page.getByText("Which bank")).toBeVisible();
  await page.locator("#employee-bankName").fill("Sonali Bank, Rajshahi");
  await page.locator("#employee-bankAccountNo").fill("0123456789012");
  await page.getByRole("button", { name: "Add employee" }).click();
  await expect(page).toHaveURL(/\/hr\/employees\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: `Rina Akter ${stamp}` })).toBeVisible();
  await expect(page.getByText("Karim Uddin (Father)")).toBeVisible();
  await expect(
    page.getByText(/Bank account · Sonali Bank, Rajshahi · 0123456789012/),
  ).toBeVisible();

  // The appointment letter, kept private.
  await page.getByRole("tab", { name: "Documents" }).click();
  await page.getByRole("button", { name: "Add a document" }).click();
  const upload = page.getByRole("dialog");
  await upload.locator("#document-title").fill("Appointment letter");
  await upload.locator('input[type="file"]').setInputFiles({
    name: "appointment.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await expect(upload.getByText("appointment.pdf")).toBeVisible();
  await upload.getByRole("button", { name: "Add document" }).click();
  await expect(page.getByRole("list", { name: "Documents" })).toContainText("Appointment letter");

  // HRM-02: ৳12,000 basic + ৳6,000 house rent − ৳500 advance recovery.
  await page.getByRole("tab", { name: "Salary" }).click();
  await page.getByRole("button", { name: "Set the salary" }).click();
  const salary = page.getByRole("dialog");
  await salary.getByRole("textbox", { name: "Basic amount" }).fill("12000");
  await salary.getByRole("textbox", { name: "House rent amount" }).fill("6000");
  await salary.getByRole("button", { name: "Remove Medical" }).click();
  await salary.getByRole("button", { name: "Remove Conveyance" }).click();
  await salary.getByRole("button", { name: "Deduction" }).click();
  await salary.getByRole("textbox", { name: "Deduction name" }).fill("Advance recovery");
  await salary.getByRole("textbox", { name: "Advance recovery amount" }).fill("500");
  await expect(salary.getByText("৳17,500.00")).toBeVisible();
  await salary.getByRole("button", { name: "Save salary" }).click();
  const history = page.getByRole("list", { name: "Salary history" });
  await expect(history).toContainText("In force");
  await expect(history).toContainText("Advance recovery");
  await expect(history).toContainText("৳17,500.00");

  // On long leave.
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.getByRole("combobox", { name: /^Status/ }).click();
  await page.getByRole("option", { name: "On long leave" }).click();
  await page.getByRole("button", { name: "Save employee" }).click();
  await expect(page).toHaveURL(/\/hr\/employees\/[0-9a-f-]{36}$/);
  await expect(page.getByText("On long leave").first()).toBeVisible();

  // Listed under the department, with the designation counted.
  await page.goto("/hr/employees");
  await page.getByRole("searchbox").fill(stamp);
  await expect(page.getByRole("table")).toContainText(`Rina Akter ${stamp}`);
  await page.goto("/hr/designations");
  await expect(designation).toContainText("1 person");
});
