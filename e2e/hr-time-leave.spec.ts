import { expect, test, type Page } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.22 on API 6.16 (HRM-03, HRM-04, HRM-05, HRM-13): next week's roster for a new cashier
 * (six morning shifts, 48 hours); a 12-hour day is refused as over the legal limit; a day is
 * entered by hand and approved; a holiday is added and three days of leave around it count as
 * two, leaving 8 of 10.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The Saturday after today (Dhaka), and its week. */
function nextWeek(): string[] {
  const today = Date.parse(`${iso(Date.now() + 6 * 3_600_000)}T00:00:00Z`);
  const weekday = new Date(today).getUTCDay();
  const saturday = today + ((6 - weekday + 7) % 7 || 7) * DAY;
  return Array.from({ length: 7 }, (_, index) => iso(saturday + index * DAY));
}

async function cell(page: Page, name: string, label: RegExp) {
  return page.getByRole("button", { name: new RegExp(`^${name}, ${label.source}`) });
}

test("roster → limits → attendance → holiday → leave", async ({ page }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{
    branches: { id: string; code: string; name: string }[];
  }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("The owner has no branch");
  const api = apiOf(page, () => branch.id);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const name = `Tania ${stamp}`;
  const employee = await api.post<{ id: string; code: string }>("/employees", {
    id: uuidv7(),
    name,
    branchId: branch.id,
    joinedOn: iso(Date.now() - 30 * DAY),
  });
  const week = nextWeek();
  const [saturday, sunday, monday, tuesday] = week as [string, string, string, string];

  // HRM-03: six morning shifts, Saturday to Thursday.
  await page.goto("/hr/rosters");
  await page.getByRole("combobox", { name: /^Branch/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await page.getByRole("button", { name: "Week after" }).click();
  await (await cell(page, name, /Sat/)).click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: /^Morning/ }).click();
  for (const day of ["Sun", "Mon", "Tue", "Wed", "Thu"])
    await form.getByRole("checkbox", { name: new RegExp(`^${day}`) }).check();
  await form.getByRole("button", { name: "Apply" }).click();
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("48h");
  await expect(page.getByText("6 unsaved changes")).toBeVisible();

  // HRM-13: a 12-hour Sunday is over the limit and cannot be saved.
  await (await cell(page, name, /Sun/)).click();
  await form.locator("#cell-start").fill("08:00");
  await form.locator("#cell-end").fill("20:00");
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Over the legal limits")).toBeVisible();
  await page.getByRole("button", { name: "Save roster" }).click();
  await expect(page.getByText(/a day over 10 hours/).last()).toBeVisible();
  await (await cell(page, name, /Sun/)).click();
  await form.getByRole("button", { name: /^Morning/ }).click();
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Over the legal limits")).toBeHidden();
  await page.getByRole("button", { name: "Save roster" }).click();
  await expect(page.getByText(/^Roster for .* saved$/)).toBeVisible();
  await page.reload();
  await page.getByRole("combobox", { name: /^Branch/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await page.getByRole("button", { name: "Week after" }).click();
  await expect(await cell(page, name, /Sat/)).toContainText("08:00–16:00");
  const saved = await api.get<{ workDate: string }[]>(
    `/rosters?branchId=${branch.id}&from=${saturday}&to=${week[6] ?? saturday}&employeeId=${employee.id}`,
  );
  expect(saved.map((entry) => entry.workDate).sort()).toEqual(week.slice(0, 6));

  // HRM-04: a forgotten clock-in entered by hand, then approved where it waits.
  await page.goto("/hr/attendance");
  await page.getByRole("button", { name: "Enter a day" }).click();
  const manual = page.getByRole("dialog");
  await manual.locator("#manual-employee").click();
  await page.getByPlaceholder("Search…").fill(stamp);
  await page.getByRole("option", { name: new RegExp(name) }).click();
  await manual.locator("#manual-note").fill("Device was off in the morning");
  await manual.getByRole("button", { name: "Save day" }).click();
  await expect(page.getByText(/entered$/)).toBeVisible();
  const attendance = page.getByRole("row").filter({ hasText: name });
  await expect(attendance).toContainText("9:00 AM");
  const approve = attendance.getByRole("button", { name: /^Approve/ });
  if (await approve.isVisible()) {
    await approve.click();
    await expect(page.getByText(/approved$/)).toBeVisible();
  }
  await expect(attendance).not.toContainText("Waiting for approval");

  // HRM-05: a holiday on the Monday, a kind of leave, and Sunday–Tuesday off counts two days.
  const code = `T${stamp
    .replace(/[^A-Z]/g, "")
    .padEnd(3, "X")
    .slice(0, 5)}`;
  await page.goto("/hr/leave/types");
  await page.getByRole("button", { name: "New kind" }).click();
  const type = page.getByRole("dialog");
  await type.locator("#type-code").fill(code);
  await type.locator("#type-name").fill(`Test leave ${stamp}`);
  await type.locator("#type-days").fill("10");
  await type.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("list", { name: "Kinds of leave" })).toContainText(
    `Test leave ${stamp}`,
  );

  await page.goto("/hr/holidays");
  const year = Number(monday.slice(0, 4));
  if (year !== new Date().getUTCFullYear()) {
    await page.getByRole("combobox", { name: "Year" }).click();
    await page.getByRole("option", { name: String(year) }).click();
  }
  await page.getByRole("button", { name: "Add a holiday" }).click();
  const holiday = page.getByRole("dialog");
  await holiday.locator("#holiday-date").fill(monday);
  await holiday.locator("#holiday-name").fill(`E2E holiday ${stamp}`);
  await holiday.getByRole("combobox", { name: /^Branch/ }).click();
  await page.getByRole("option", { name: `${branch.code} · ${branch.name}` }).click();
  await holiday.getByRole("button", { name: "Add holiday" }).click();
  await expect(page.getByRole("list", { name: `Holidays ${year}` })).toContainText(
    `E2E holiday ${stamp}`,
  );

  try {
    await page.goto("/hr/leave");
    await page.getByRole("button", { name: "Record leave" }).click();
    const leave = page.getByRole("dialog");
    await leave.locator("#leave-employee").click();
    await page.getByPlaceholder("Search…").fill(stamp);
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await leave.getByRole("combobox", { name: /^Kind of leave/ }).click();
    await page.getByRole("option", { name: `Test leave ${stamp}` }).click();
    await leave.locator("#leave-from").fill(sunday);
    await leave.locator("#leave-to").fill(tuesday);
    await expect(leave.getByText("Counts as 2 days")).toBeVisible();
    await leave.getByRole("button", { name: "Record leave" }).click();
    await expect(page.getByText("Leave recorded")).toBeVisible();
    const request = page.getByRole("row").filter({ hasText: name });
    const decide = request.getByRole("button", { name: /^Decide/ });
    if (await decide.isVisible()) {
      await decide.click();
      await page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
      await expect(page.getByText("Leave approved")).toBeVisible();
    }

    await page.goto(`/hr/employees/${employee.id}`);
    await page.getByRole("tab", { name: "Leave" }).click();
    const balance = page
      .getByRole("list", { name: /^Leave balance/ })
      .getByRole("listitem")
      .filter({ hasText: `Test leave ${stamp}` });
    await expect(balance).toContainText("8");
    await expect(balance).toContainText("of 10 left");
  } finally {
    // The holiday is taken off again: the dev books are shared.
    await page.goto("/hr/holidays");
    if (year !== new Date().getUTCFullYear()) {
      await page.getByRole("combobox", { name: "Year" }).click();
      await page.getByRole("option", { name: String(year) }).click();
    }
    await page.getByRole("button", { name: `Remove E2E holiday ${stamp}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.getByText(`E2E holiday ${stamp} removed`)).toBeVisible();
  }
});
