import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E1 on the ORG-13 API: a second company of the owner is added with its own BIN and TIN;
 * a new branch is moved to it from the branch form; the entity counts the branch and cannot be
 * stopped while it has one; the branch list filters by it; its own VAT return opens. The branch
 * is closed at the end (with any an earlier run left open): its code sorts before the seeded
 * "MN", so left open it would become every later spec's first branch.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

test("legal entity → branch moved to it → filter → its VAT return", async ({ page }) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const owner = apiOf(page, () => null);
  const stamp = Date.now().toString(36).toUpperCase();
  const code = `FF${stamp.slice(-5)}`;
  const name = `Fresh Foods ${stamp}`;
  const digits = Date.now().toString();
  const bin = digits.slice(-9);
  const tin = digits.slice(-12).padStart(12, "1");

  // ORG-13: the second company.
  await page.goto("/settings/legal-entities");
  await expect(
    page
      .getByRole("list", { name: "Legal entities" })
      .getByRole("listitem")
      .filter({ hasText: "Main" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "New legal entity" }).click();
  const form = page.getByRole("dialog");
  await form.locator("#entity-name").fill(name);
  await form.locator("#entity-code").fill(code);
  await form.locator("#entity-legal").fill(`${name} Limited`);
  await form.getByRole("switch", { name: /Registered for VAT/ }).click();
  await form.getByRole("button", { name: "Add legal entity" }).click();
  await expect(form.getByText("A VAT-registered entity needs its BIN")).toBeVisible();
  await form.locator("#entity-bin").fill(bin);
  await form.locator("#entity-tin").fill(tin);
  await form.getByRole("button", { name: "Add legal entity" }).click();
  await expect(page.getByText(`${name} added`)).toBeVisible();
  const card = page
    .getByRole("list", { name: "Legal entities" })
    .getByRole("listitem")
    .filter({ hasText: name });
  await expect(card).toContainText("VAT registered");
  await expect(card).toContainText(bin);

  // A new branch, moved to the company from its form.
  const branchId = uuidv7();
  const branchCode = `L${stamp.slice(-3)}`;
  await owner.post("/branches", {
    id: branchId,
    code: branchCode,
    name: `E2E entity shop ${stamp}`,
  });
  await page.goto(`/settings/branches/${branchId}`);
  await page.getByRole("combobox", { name: /^Legal entity/ }).click();
  await page.getByRole("option", { name: `${code} · ${name}` }).click();
  await page.getByRole("button", { name: "Save branch" }).click();
  await expect(page.getByText(`Legal entity: ${code} · ${name}`)).toBeVisible();

  // The entity counts it and cannot be stopped while it trades.
  await page.goto("/settings/legal-entities");
  await expect(card.getByRole("link", { name: "1" })).toBeVisible();
  await expect(card.getByRole("button", { name: `Stop ${name}` })).toBeDisabled();

  // The branch list, filtered to the entity from its card.
  await card.getByRole("link", { name: "1" }).click();
  await expect(page).toHaveURL(/\/settings\/branches\?.*legalEntityId=/);
  const table = page.getByRole("table");
  await expect(table).toContainText(branchCode);
  await expect(table.getByRole("row")).toHaveCount(2);

  // Its own VAT return: the entity's name and BIN head it.
  await page.goto("/vat/return");
  await page.getByRole("combobox", { name: /^Legal entity/ }).click();
  await page.getByRole("option", { name: `${code} · ${name}` }).click();
  await expect(page.getByText(`${name} Limited · BIN ${bin}`).first()).toBeVisible();

  const shops = await owner.get<{ id: string; name: string; isActive: boolean }[]>(
    "/branches?q=E2E%20entity%20shop&status=active&pageSize=100",
  );
  await Promise.all(
    shops
      .filter((shop) => shop.name.startsWith("E2E entity shop"))
      .map((shop) =>
        owner.post(`/branches/${shop.id}/deactivate`, { reason: "End of the e2e test." }),
      ),
  );
});
