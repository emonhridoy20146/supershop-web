import { expect, test } from "@playwright/test";

const username = process.env.E2E_USERNAME ?? "owner";
const password = process.env.E2E_PASSWORD ?? "";

test.beforeAll(() => {
  if (!password) throw new Error("Set E2E_PASSWORD to the seeded owner's password");
});

test("a visitor is sent to sign-in and returns to the page asked for", async ({ page }) => {
  await page.goto("/settings/users");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Fusers/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

  await page.getByLabel("Phone number or username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/settings\/users$/);
  await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();
});

test("a wrong sign-in is refused and stays on the sign-in page", async ({ page }) => {
  await page.goto("/login");
  // An account that does not exist: failed attempts on a real one would lock it (AUTH-09).
  await page.getByLabel("Phone number or username").fill("e2e-nobody");
  await page.getByLabel("Password", { exact: true }).fill("not-the-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("sign in → dashboard shell → sign out", async ({ page, isMobile }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto("/login");
  await page.getByLabel("Phone number or username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Owner");
  await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible();

  // The shell: navigation for this width, branch switcher, search.
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await expect(navigation.filter({ visible: true }).first()).toBeVisible();
  if (isMobile) {
    // Phones show the first screens in the bottom bar and every other one under "More".
    await navigation
      .filter({ visible: true })
      .first()
      .getByRole("button", { name: "More" })
      .click();
    await page
      .getByRole("dialog", { name: "All screens" })
      .getByRole("link", { name: "Settings" })
      .click();
  } else {
    await navigation
      .filter({ visible: true })
      .first()
      .getByRole("link", { name: "Settings" })
      .click();
  }
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("link", { name: /Roles and permissions/ }).first()).toBeVisible();

  if (!isMobile) {
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  }

  // No horizontal page scroll at this width (05 §5).
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: /^Account menu for/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);

  // The session is gone: a protected page redirects again.
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  expect(consoleErrors.filter((text) => !text.includes("401"))).toEqual([]);
});
