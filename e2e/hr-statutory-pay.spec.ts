import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E8 part 2 on the D-154 API (HRM-15, HRM-17): a woman with over six months' service gives
 * notice; her maternity leave is recorded (from up to eight weeks before the birth) with
 * the benefit worked out, and the birth recorded. Her salary tax is set to a fixed monthly amount
 * and back to the rates, which show the year's estimate; the tax-on-salaries register opens.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const iso = (ms: number) => new Date(ms + 6 * 3_600_000).toISOString().slice(0, 10);

test("maternity leave with benefit and birth; salary tax profile and register", async ({
  page,
}) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("No branch");
  const api = apiOf(page, () => branchId);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const joinedOn = iso(Date.now() - 400 * 86_400_000);
  const employee = await api.post<{ id: string; name: string }>("/employees", {
    id: uuidv7(),
    name: `Sharmin ${stamp}`,
    branchId,
    gender: "female",
    joinedOn,
  });
  await api.post(`/employees/${employee.id}/salary-structures`, {
    id: uuidv7(),
    effectiveFrom: joinedOn,
    components: [
      { component: "basic", amountPaisa: 4_000_000 },
      { component: "house_rent", amountPaisa: 2_000_000 },
    ],
  });

  // HRM-15: the leave from her notice.
  const expected = iso(Date.now() + 40 * 86_400_000);
  await page.goto("/hr/maternity");
  await page
    .getByRole("button", { name: /Record maternity leave|More actions/ })
    .first()
    .click();
  const menu = page.getByRole("menuitem", { name: "Record maternity leave" });
  if (await menu.count()) await menu.click();
  await expect(page).toHaveURL(/\/hr\/maternity\/new$/);
  await page.locator("#maternity-employee").click();
  await page.getByPlaceholder("Search…").fill(employee.name);
  await page.getByRole("option", { name: new RegExp(employee.name) }).click();
  await page.locator("#maternity-expected").fill(expected);
  await expect(page.locator("#maternity-starts")).not.toHaveValue("");
  await expect(page.getByText(/at the earliest \(eight weeks before/)).toBeVisible();
  await page.getByRole("button", { name: "Record leave" }).click();
  await expect(page).toHaveURL(/\/hr\/maternity\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: employee.name })).toBeVisible();
  await expect(page.getByText(/\(\d+ days\)/)).toBeVisible();
  await expect(page.getByText("Daily rate")).toBeVisible();
  await expect(page.getByText("No maternity benefit")).toHaveCount(0);

  await page.getByRole("button", { name: "Record the birth" }).click();
  const birth = page.getByRole("dialog");
  await birth.locator("#maternity-born").fill(iso(Date.now()));
  await birth.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Birth recorded")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record the birth" })).toHaveCount(0);

  await page.goto("/hr/maternity");
  await expect(page.getByRole("row").filter({ hasText: employee.name })).toBeVisible();

  // HRM-17: a fixed amount each month, then back to the rates with the year's estimate.
  await page.goto(`/hr/employees/${employee.id}`);
  await page.getByRole("tab", { name: "Income tax" }).click();
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page.locator("#tax-mode").click();
  await page.getByRole("option", { name: "A fixed amount each month" }).click();
  await page.locator("#tax-fixed").fill("500");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Tax settings saved")).toBeVisible();
  await expect(page.getByText("A fixed amount each month")).toBeVisible();
  await expect(page.getByText("৳500.00")).toBeVisible();
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page.locator("#tax-mode").click();
  await page.getByRole("option", { name: "Worked out from the tax rates" }).click();
  await page.locator("#tax-investment").fill("50000");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Tax settings saved").last()).toBeVisible();
  const estimate = page.getByRole("definition").filter({ hasText: "৳" });
  await expect(page.getByText("Salary for the year")).toBeVisible();
  await expect(page.getByText("Withheld each month")).toBeVisible();
  await expect(estimate.first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Certificate of tax deducted" })).toBeVisible();

  await page.goto("/hr/salary-tax");
  await expect(page.getByRole("heading", { name: "Tax on salaries" })).toBeVisible();
  await expect(
    page
      .getByRole("table", { name: "Tax withheld by month" })
      .or(page.getByText("Nothing withheld this year")),
  ).toBeVisible();
});
