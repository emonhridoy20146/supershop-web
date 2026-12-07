import { expect, test, type Page } from "@playwright/test";
import type { FeatureFlagDto, ImpersonationDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.23 on 7.16 part 2 (OPS-05, OPS-08, D-184): the owner switches the analytics workspace
 * off for their branch (a reason is required) and the executive drill-down off for the business;
 * the workspace screen says so, its tabs go, and the dashboard stays at the company level. Then
 * the owner views the system as a cashier: a read-only band with the time left, a change is
 * refused, Stop brings them back, and the session is in the view-as history.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the flags are shared");
test.beforeEach(requirePassword);

const WORKSPACE = "web.analyticsWorkspace";
const DRILL = "web.executiveDrilldown";
const CASHIER_PERMISSIONS = ["dashboard.view", "notification.view", "branch.view", "product.view"];

/** Every flag back to on for the business, with no branch exceptions. */
async function resetFlags(page: Page) {
  const api = apiOf(page, () => null);
  await Promise.all(
    [WORKSPACE, DRILL].map((key) =>
      api.put(`/feature-flags/${key}`, { enabled: true, branches: [], note: "E2E reset" }),
    ),
  );
}

/** A header action is a button on wide screens and sits in "More actions" otherwise. */
async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) await page.getByRole("button", { name: "More actions" }).click();
  await button
    .or(page.getByRole("menuitem", { name, exact: true }))
    .first()
    .click();
}

test("feature flags hide the analytics workspace and the drill-down", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ branches: { id: string; name: string }[] }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("The owner has no branch");
  try {
    await page.goto("/settings/feature-flags");
    const list = page.getByRole("list", { name: "Feature flags" });
    await expect(list).toBeVisible({ timeout: FIRST_LOAD_MS });
    await page.getByRole("button", { name: "Change Analytics workspace" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: `${branch.name}: Analytics workspace` }).click();
    await page.getByRole("option", { name: "Off here" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText("Say why, for the audit log")).toBeVisible();
    await dialog.getByLabel("Why").fill("Trying the dashboard alone at this branch");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
    const card = list.getByRole("listitem").filter({ hasText: "Analytics workspace" }).first();
    await expect(card.getByText(`On, off at ${branch.name}`)).toBeVisible();
    const saved = await api.get<FeatureFlagDto[]>("/feature-flags");
    expect(saved.find((flag) => flag.key === WORKSPACE)?.branches).toEqual([
      { branch: { id: branch.id, name: branch.name }, enabled: false },
    ]);

    // The drill-down off for the whole business.
    await page.getByRole("button", { name: "Change Executive drill-down" }).click();
    await dialog.getByRole("switch", { name: "On for the business" }).click();
    await dialog.getByLabel("Why").fill("Figures only for the board this month");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });

    // The workspace says it is off and its tabs are gone.
    await page.goto("/analytics");
    await expect(
      page.getByRole("heading", { name: "Analytics workspace is switched off" }),
    ).toBeVisible({ timeout: FIRST_LOAD_MS });
    const tabs = page.getByRole("navigation", { name: "Analytics" });
    await expect(tabs.getByRole("link", { name: "Explore" })).toHaveCount(0);
    await expect(tabs.getByRole("link", { name: "Scheduled emails" })).toHaveCount(0);
    await page.getByRole("link", { name: "Open the executive dashboard" }).click();

    // The dashboard stays at the company level: no drill path, rows are not buttons.
    await expect(page.getByRole("heading", { name: "Executive dashboard" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(page.getByRole("heading", { name: "Branches" })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByRole("navigation", { name: "Drill path" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: `${branch.name}: see its categories` }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open in the workspace" })).toHaveCount(0);
  } finally {
    await resetFlags(page);
  }
  // Back on: the drill is offered again.
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Drill path" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
});

test("the owner views the system as a cashier, read-only, and stops", async ({ page, browser }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const cashier = await staffMember(browser, page, branchId, {
    roleKey: `e2e-view-as-${uuidv7()}`,
    permissions: CASHIER_PERMISSIONS,
    label: "ViewAs",
  });
  const [user] = await api.get<{ id: string }[]>(
    `/users?q=${encodeURIComponent(cashier.name)}&pageSize=1`,
  );
  if (!user) throw new Error("The cashier was not made");

  await page.goto(`/settings/users/${user.id}`);
  await expect(page.getByRole("heading", { name: cashier.name })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await headerAction(page, "View as this user");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: `View as ${cashier.name}` }).click();
  await expect(
    dialog.getByText("Say why in at least 10 characters (the user is told)"),
  ).toBeVisible();
  await dialog.getByLabel("Why").fill("They cannot find the product list");
  await dialog.getByLabel("For how long (minutes)").fill("10");
  await dialog.getByRole("button", { name: `View as ${cashier.name}` }).click();

  // Their dashboard, under a band that says whose view it is and how long is left.
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: ROUND_TRIP_MS });
  const band = page.getByRole("status", { name: "Viewing as another user" });
  await expect(band).toContainText(`Viewing as ${cashier.name}`, { timeout: FIRST_LOAD_MS });
  // "9:58 left": minutes and seconds remaining. https://regex101.com/?regex=%5Cd%2B%3A%5Cd%5Cd%20left&testString=9%3A58%20left
  await expect(band).toContainText(/\d+:\d\d left/);
  const viewed = await api.get<{ user: { id: string }; impersonation: { id: string } | null }>(
    "/auth/me",
  );
  expect(viewed.user.id).toBe(user.id);
  // Read-only: a change is refused.
  await expect(
    api.post("/customers", { id: uuidv7(), name: "E2E not allowed", phone: "01700000000" }),
  ).rejects.toThrow("422");

  // Stop: the owner is back on the cashier's page, and the band is gone.
  await band.getByRole("button", { name: "Stop viewing" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/settings/users/"), {
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByRole("status", { name: "Viewing as another user" })).toHaveCount(0);
  const back = await api.get<{ user: { id: string }; impersonation: unknown }>("/auth/me");
  expect(back.impersonation).toBeNull();

  // The history keeps it.
  const sessionId = viewed.impersonation?.id ?? "";
  const session = await api.get<ImpersonationDto>(`/impersonation/${sessionId}`);
  expect(session).toMatchObject({ active: false, endReason: "stopped" });
  await page.goto("/settings/view-as");
  const history = page.getByRole("list", { name: "View-as sessions" });
  await expect(
    history.getByRole("listitem").filter({ hasText: cashier.name }).first(),
  ).toContainText("They cannot find the product list", { timeout: FIRST_LOAD_MS });

  // The cashier sees it on their own account page, where the notice links.
  await cashier.page.goto("/account#security");
  const mine = cashier.page.getByRole("list", { name: "Support views of your account" });
  await expect(mine.getByRole("listitem").first()).toContainText(
    "They cannot find the product list",
    { timeout: FIRST_LOAD_MS },
  );
  await expect(mine.getByRole("listitem").first()).toContainText("viewed the system as you");
  await cashier.page.context().close();
});
