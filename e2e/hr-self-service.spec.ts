import { expect, test } from "@playwright/test";
import { apiOf, e2eLeaveType, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.22 on API 6.16 (HRM-04, HRM-05, HRM-11): a cashier with only self-service clocks in
 * and out from the phone (no branch area set, so the day waits for approval), asks for a day of
 * leave, and sees it approved by the owner.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("staff: clock in → clock out → ask for leave → approved", async ({ page, browser }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const owner = apiOf(page, () => branchId);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);

  const role = await owner.post<{ id: string }>("/roles", {
    id: uuidv7(),
    name: `E2E self-service ${stamp}`,
    permissions: ["hr.self"],
  });
  const username = `e2eself${stamp.toLowerCase()}`;
  const password = `Self-${Date.now()}!x`;
  const { user } = await owner.post<{ user: { id: string } }>("/users", {
    id: uuidv7(),
    name: `Sumi ${stamp}`,
    username,
    roleIds: [role.id],
    branchIds: [branchId],
    password,
  });
  await owner.post("/employees", {
    id: uuidv7(),
    name: `Sumi ${stamp}`,
    branchId,
    userId: user.id,
    joinedOn: new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10),
  });
  const { name: leaveType } = await e2eLeaveType(page);

  // At the shop in Rajshahi: the phone shares where it is.
  const staff = await (
    await browser.newContext({
      geolocation: { latitude: 24.3745, longitude: 88.6042 },
      permissions: ["geolocation"],
    })
  ).newPage();
  await staff.goto("/login?next=/m/me");
  await staff.getByLabel("Phone number or username").fill(username);
  await staff.getByLabel("Password", { exact: true }).fill(password);
  await staff.getByRole("button", { name: "Sign in" }).click();
  await expect(staff).not.toHaveURL(/\/login/, { timeout: 60_000 });
  if (staff.url().includes("change-password")) {
    const next = `${password}2`;
    await staff.getByLabel(/Temporary password|Current password/).fill(password);
    await staff.getByLabel("New password", { exact: true }).fill(next);
    await staff.getByLabel(/Repeat/).fill(next);
    await staff.getByRole("button", { name: /Change password/ }).click();
    await expect(staff).not.toHaveURL(/change-password/, { timeout: 60_000 });
  }
  await staff.goto("/m/me");
  await expect(staff.getByRole("heading", { name: "Me" })).toBeVisible({ timeout: 60_000 });

  // HRM-07: no salary yet, so no payslip.
  await expect(staff.getByText("No payslips yet")).toBeVisible();

  // HRM-04: no branch area is set, so a phone clock-in waits for the manager.
  await expect(staff.getByText("Not clocked in today.")).toBeVisible();
  await expect(staff.getByRole("button", { name: "Clock out" })).toBeDisabled();
  await staff.getByRole("button", { name: "Clock in" }).click();
  await expect(staff.getByText(/^Clocked in at/)).toBeVisible();
  const today = staff.getByRole("status").filter({ hasText: "Waiting for approval" });
  await expect(today).toBeVisible();
  // HRM-11: the day is still there after reopening the page.
  await staff.reload();
  await expect(today).toBeVisible();
  await expect(staff.getByRole("button", { name: "Clock in" })).toBeDisabled();
  await staff.getByRole("button", { name: "Clock out" }).click();
  await expect(staff.getByText(/^Clocked out at/)).toBeVisible();
  await expect(staff.getByRole("button", { name: "Clock out" })).toBeDisabled();

  // HRM-05: a day of leave three days ahead.
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  await staff.getByRole("button", { name: "Ask for leave" }).click();
  const ask = staff.getByRole("dialog");
  await ask.getByRole("combobox", { name: /^Kind of leave/ }).click();
  await staff.getByRole("option", { name: leaveType, exact: true }).click();
  await ask.locator("#leave-from").fill(day);
  await ask.locator("#leave-to").fill(day);
  await ask.getByRole("button", { name: "Ask" }).click();
  await expect(staff.getByText("Leave asked for")).toBeVisible();
  const mine = staff.getByRole("list", { name: "My leave" }).getByRole("listitem").first();
  await expect(mine).toContainText(leaveType);
  await expect(mine).toContainText("Waiting");

  // The owner approves it.
  await page.goto("/hr/leave");
  const request = page.getByRole("row").filter({ hasText: `Sumi ${stamp}` });
  await request.getByRole("button", { name: /^Decide/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Leave approved")).toBeVisible();

  await staff.reload();
  await expect(mine).toContainText("Approved");
  await expect(
    staff
      .getByRole("list", { name: /^Leave balance/ })
      .getByRole("listitem")
      .filter({ hasText: leaveType }),
  ).toContainText("9");
});
