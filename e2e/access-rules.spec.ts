import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn } from "./helpers";

/**
 * Task 8.2a part 2 web (06 §12a, D-232): the back-office network allow-list and the shorter
 * sign-in lifetimes for some roles, on the rules page. Saving the allow-list from a network that
 * is not on it is refused (IP_ALLOWLIST_LOCKOUT), so this test never shuts the owner out; both
 * settings go back to what they were in `finally`.
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const LONG_TEST_MS = 240_000;
const ALLOW_LIST_KEY = "security.backOfficeIpAllowList";
const LIFETIMES_KEY = "security.roleSessionLifetimes";
/** TEST-NET-3 (RFC 5737): never the network the test runs from. */
const FOREIGN_RANGE = "203.0.113.0/24";
const IDLE_TOO_SHORT = 4;
const IDLE_SAVED = 120;

type Setting = { key: string; value: unknown };
type Lifetime = { role: string; idleMinutes: number; absoluteMinutes: number };

test("the network allow-list and the role sign-in lifetimes", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const before = await api.get<Setting[]>("/settings");
  const original = (key: string) => before.find((setting) => setting.key === key)?.value;
  try {
    await page.goto("/settings/rules");
    const security = page.locator("#rules-security");
    const lifetimes = security
      .getByRole("listitem")
      .filter({ has: page.getByText("Shorter sign-in lifetimes for some roles", { exact: true }) });
    await expect(lifetimes.getByRole("button", { name: "Remove Owner" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    const idle = lifetimes.getByLabel("Idle (minutes)").first();
    await expect(idle).toHaveValue("240");
    await expect(lifetimes.getByLabel("In all (minutes)").first()).toHaveValue("4320");
    await idle.fill(String(IDLE_TOO_SHORT));
    await lifetimes.getByRole("button", { name: "Save" }).click();
    await expect(
      lifetimes.getByText("Each role once, idle 5–720 minutes and in all 60–10,080 minutes"),
    ).toBeVisible({ timeout: ROUND_TRIP_MS });
    await idle.fill(String(IDLE_SAVED));
    await lifetimes.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Shorter sign-in lifetimes for some roles saved")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    const saved = await api.get<{ key: string; value: Lifetime[] }[]>("/settings");
    const rows = saved.find((setting) => setting.key === LIFETIMES_KEY)?.value;
    expect(rows?.find((row) => row.role === "owner")?.idleMinutes).toBe(IDLE_SAVED);

    const allowList = security
      .getByRole("listitem")
      .filter({ has: page.getByText("Back-office network allow-list", { exact: true }) });
    const onlyThese = allowList.getByRole("switch", { name: "Only allow these networks" });
    await expect(onlyThese).not.toBeChecked();
    await onlyThese.click();
    await allowList.getByRole("button", { name: "Save" }).click();
    // On with no address would shut everyone out: refused before it is sent.
    await expect(allowList.getByText("add at least one when the list is on")).toBeVisible();
    await allowList.getByLabel("Addresses and ranges, one per line").fill(FOREIGN_RANGE);
    await expect(
      allowList.getByRole("checkbox", { name: "Browser back office and web POS" }),
    ).toBeChecked();
    await allowList.getByRole("button", { name: "Save" }).click();
    // The API refuses a list that leaves out the network the owner is saving from.
    await expect(allowList.getByText("or you would be shut out")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    // The sign-in's own address is offered; adding it fills the box. Not saved: e2e keeps the
    // allow-list off.
    await expect(allowList.getByText("You signed in from")).toBeVisible();
    const ranges = allowList.getByLabel("Addresses and ranges, one per line");
    const before = (await ranges.inputValue()).split("\n").length;
    await allowList.getByRole("button", { name: "Add it to the list" }).click();
    await expect.poll(async () => (await ranges.inputValue()).split("\n").length).toBe(before + 1);
    await expect(allowList.getByText("It is on the list.")).toBeVisible();
    const after = await api.get<{ key: string; value: { enabled: boolean } }[]>("/settings");
    const list = after.find((setting) => setting.key === ALLOW_LIST_KEY)?.value;
    expect(list?.enabled).toBe(false);
  } finally {
    await api.put(`/settings/${LIFETIMES_KEY}`, { value: original(LIFETIMES_KEY) });
    await api.put(`/settings/${ALLOW_LIST_KEY}`, { value: original(ALLOW_LIST_KEY) });
  }
});
