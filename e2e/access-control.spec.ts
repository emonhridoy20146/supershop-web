import { expect, test, type Page } from "@playwright/test";
import { apiOf, portalSignIn, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E2 on the D-147 API.
 * AUTH-13: a supplier's main portal user signs in with a password and the code sent by SMS.
 * AUTH-12: they add a Sales colleague, who sees no money pages and is turned away from them.
 * AUTH-11: the owner gives a staff user a legal entity, so a branch opened later is theirs too.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

/** Signs in to the portal and replaces the temporary password. */
async function portalFirstSignIn(portal: Page, phone: string, temporary: string) {
  await portal.goto("/supplier/login");
  await portalSignIn(portal, phone, temporary);
  await expect(portal).toHaveURL(/\/supplier\/change-password/, { timeout: 60_000 });
  const chosen = `Portal-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal).not.toHaveURL(/change-password/, { timeout: 60_000 });
}

test("portal two-step sign-in → Sales colleague kept from money", async ({ page, browser }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const [supplier] = await owner.get<{ id: string; name: string }[]>(
    "/suppliers?pageSize=1&status=active",
  );
  if (!supplier) throw new Error("No supplier");
  const stamp = Date.now().toString();
  const mainPhone = `01766${stamp.slice(-6)}`;
  const salesPhone = `01877${stamp.slice(-6)}`;
  const created = await owner.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: `E2E Main ${stamp.slice(-4)}`, phone: mainPhone },
  );
  if (!created.temporaryPassword) throw new Error("No temporary password was made");

  // AUTH-13: a wrong code is refused, the right one lets the main user in.
  const main = await (await browser.newContext()).newPage();
  await main.goto("/supplier/login");
  await main.getByLabel("Phone number or e-mail").fill(mainPhone);
  await main.getByLabel("Password", { exact: true }).fill(created.temporaryPassword);
  await main.getByRole("button", { name: "Sign in" }).click();
  await expect(main.getByRole("heading", { name: "Enter the code" })).toBeVisible({
    timeout: 60_000,
  });
  await main.getByLabel("Code from the SMS").fill("000000");
  await main.getByRole("button", { name: "Sign in" }).click();
  await expect(main.getByText(/That code is wrong or has expired/)).toBeVisible();
  await main.getByRole("button", { name: "Use another account" }).click();
  await portalFirstSignIn(main, mainPhone, created.temporaryPassword);

  // AUTH-12: the main user sees every page, users included, and adds a Sales colleague.
  const mainNav = main.getByRole("navigation", { name: "Portal" });
  await expect(mainNav.getByRole("link", { name: "Payments" })).toBeVisible();
  await mainNav.getByRole("link", { name: "Users" }).click();
  await expect(main.getByRole("heading", { name: "Users" })).toBeVisible();
  await main.getByRole("button", { name: "Add a user" }).click();
  const form = main.getByRole("dialog");
  const salesName = `E2E Sales ${stamp.slice(-4)}`;
  await form.getByRole("button", { name: "Add user" }).click();
  await expect(form.getByText("Enter their name")).toBeVisible();
  await form.locator("#portal-user-name").fill(salesName);
  await form.getByRole("button", { name: "Add user" }).click();
  await expect(form.getByText(/^Enter their mobile/)).toBeVisible();
  await form.locator("#portal-user-phone").fill(salesPhone);
  await expect(form.getByRole("combobox", { name: /^Role/ })).toContainText("Sales");
  await form.getByRole("button", { name: "Add user" }).click();
  const shown = main.getByRole("dialog").filter({ hasText: `${salesName} can sign in` });
  await expect(shown).toBeVisible();
  const salesPassword = (await shown.locator("code").textContent())?.trim() ?? "";
  expect(salesPassword.length).toBeGreaterThan(7);
  await shown.getByRole("button", { name: "Done" }).click();
  const row = main
    .getByRole("list", { name: "Portal users" })
    .getByRole("listitem")
    .filter({ hasText: salesName });
  await expect(row).toContainText("Sales");
  await expect(row).toContainText("not signed in yet");

  // The Sales colleague: orders and bills, but no payments, statement or users.
  const sales = await (await browser.newContext()).newPage();
  await portalFirstSignIn(sales, salesPhone, salesPassword);
  const salesNav = sales.getByRole("navigation", { name: "Portal" });
  await expect(salesNav.getByRole("link", { name: "Orders" })).toBeVisible();
  await expect(salesNav.getByRole("link", { name: "Payments" })).toHaveCount(0);
  await expect(salesNav.getByRole("link", { name: "Statement" })).toHaveCount(0);
  await expect(salesNav.getByRole("link", { name: "Users" })).toHaveCount(0);
  await sales.goto("/supplier/payments");
  await expect(sales.getByText("Not for your account")).toBeVisible();
  await sales.goto("/supplier/users");
  await expect(sales.getByText("Not for your account")).toBeVisible();

  // Switched off by the main user, the colleague is shown as off.
  await row.getByRole("button", { name: `Switch off ${salesName}` }).click();
  await expect(main.getByText(`${salesName} switched off`)).toBeVisible();
  await expect(row).toContainText("Off");
});

test("a legal entity granted to a user covers a branch opened later", async ({ page, browser }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const me = await owner.get<{ branches: { id: string }[] }>("/auth/me");
  const home = me.branches[0]?.id;
  if (!home) throw new Error("The owner has no branch");
  const entities =
    await owner.get<{ id: string; code: string; isDefault: boolean }[]>("/legal-entities");
  const company = entities.find((entity) => entity.isDefault);
  if (!company) throw new Error("No main legal entity");

  const role = await owner.post<{ id: string }>("/roles", {
    id: uuidv7(),
    name: `E2E scope ${stamp}`,
    permissions: ["dashboard.view"],
  });
  const username = `e2escope${stamp.toLowerCase()}`;
  const password = `Grant-${Date.now()}!x`;
  const { user } = await owner.post<{ user: { id: string } }>("/users", {
    id: uuidv7(),
    name: `E2E Scope ${stamp}`,
    username,
    roleIds: [role.id],
    branchIds: [home],
    password,
  });

  // AUTH-11: the owner ticks the company on the user's page.
  await page.goto(`/settings/users/${user.id}`);
  await page.getByRole("tab", { name: "Roles and branches" }).click();
  const scope = page.getByRole("region", { name: "Regions and legal entities" });
  const save = scope.getByRole("button", { name: "Save regions and entities" });
  await expect(save).toBeDisabled();
  await scope
    .getByRole("group", { name: "Legal entities" })
    .getByRole("checkbox", { name: new RegExp(`^${company.code} · `) })
    .check();
  await save.click();
  await expect(page.getByText("Regions and legal entities saved")).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Roles and branches" }).click();
  await expect(
    scope
      .getByRole("group", { name: "Legal entities" })
      .getByRole("checkbox", { name: new RegExp(`^${company.code} · `) }),
  ).toBeChecked();

  // A branch opened afterwards (in the main company) is the user's without another change.
  const later = uuidv7();
  await owner.post("/branches", {
    id: later,
    code: `S${stamp.slice(-3)}`,
    name: `E2E later ${stamp}`,
  });
  const staff = await (await browser.newContext()).newPage();
  await staff.goto("/login");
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
  // The API lets them work there…
  await apiOf(staff, () => later).get("/dashboard");
  // …and the branch is offered to them, so the switcher lists it.
  const theirs = await apiOf(staff, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  expect(theirs.branches.map((branch) => branch.id)).toContain(later);
});
