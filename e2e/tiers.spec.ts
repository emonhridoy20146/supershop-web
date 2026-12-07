import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.6 web part of 7.18 (MKT-01, D-168): the tier ladder, a tier made and edited in the UI,
 * the nightly check run on demand, a customer's tier set by hand with its history, and tiers
 * offered as promotion eligibility (tier pricing).
 */
interface TierDto {
  readonly id: string;
  readonly name: string;
  readonly rank: number;
  readonly minSpendPaisa: number;
  readonly earnMultiplierBp: number;
  readonly benefits: string | null;
  readonly isActive: boolean;
}

/** Closes the tiers e2e runs leave, so ranks stay free (only active tiers hold one). */
let cleanup: (() => Promise<unknown>) | null = null;
test.afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

test("tier ladder, a customer's tier and tier pricing", async ({ page }) => {
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const closeE2eTiers = async () => {
    const tiers = await api.get<TierDto[]>("/tiers?active=active&pageSize=100");
    for (const tier of tiers.filter((entry) => entry.name.startsWith("E2E "))) {
      const { id, ...rest } = tier;
      await api.patch(`/tiers/${id}`, {
        name: rest.name,
        rank: rest.rank,
        minSpendPaisa: rest.minSpendPaisa,
        earnMultiplierBp: rest.earnMultiplierBp,
        benefits: rest.benefits,
        isActive: false,
      });
    }
  };
  await closeE2eTiers();
  cleanup = closeE2eTiers;
  const name = `E2E Platinum ${stamp}`;

  // MKT-01: a new tier above the others.
  await page.goto("/customers/tiers");
  await expect(page.getByRole("heading", { name: "Membership tiers" })).toBeVisible();
  await page.getByRole("button", { name: "New tier" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add tier" }).click();
  await expect(dialog.getByText("Name the tier")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Name", exact: false }).first().fill(name);
  await dialog.getByLabel(/Spend that earns it/).fill("90000000");
  await dialog.getByRole("combobox", { name: "Points earned" }).click();
  await page.getByRole("option", { name: "×2 points", exact: true }).click();
  await dialog.getByLabel("Benefits").fill("Free home delivery");
  await dialog.getByRole("button", { name: "Add tier" }).click();
  await expect(page.getByText(`${name} added`)).toBeVisible();
  const card = page.getByRole("listitem").filter({ hasText: name });
  await expect(card.getByText("×2")).toBeVisible();
  await expect(card.getByText("Free home delivery")).toBeVisible();

  // Edit it.
  await card.getByRole("button", { name: `Edit ${name}` }).click();
  await dialog.getByLabel("Benefits").fill("Free home delivery and early sale access");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(`${name} saved`)).toBeVisible();
  await expect(card.getByText("early sale access")).toBeVisible();

  // The nightly check, now.
  // A header action is a button on wide screens and sits in "More actions" on phones.
  const checkNow = page.getByRole("button", { name: "Check every customer now" });
  if (await checkNow.isVisible()) await checkNow.click();
  else {
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Check every customer now" }).click();
  }
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText(/customers checked, \d+ changed tier/)).toBeVisible();

  // A customer given the tier by hand.
  const customer = await api.post<{ id: string }>("/customers", {
    id: uuidv7(),
    name: `E2E tier ${stamp}`,
    phone: `019${String(stamp).slice(-8)}`,
  });
  await page.goto(`/customers/${customer.id}?tab=tier`);
  await expect(page.getByText("No tier").first()).toBeVisible();
  await page.getByRole("button", { name: "Set tier" }).click();
  await dialog.getByRole("combobox", { name: "Tier" }).click();
  await page.getByRole("option", { name }).click();
  await dialog.getByRole("button", { name: "Set tier" }).click();
  await expect(dialog.getByText("Say why")).toBeVisible();
  await dialog.getByLabel(/Reason/).fill("Corporate account holder");
  await dialog.getByRole("button", { name: "Set tier" }).click();
  await expect(page.getByText("Tier set")).toBeVisible();
  const changes = page.getByRole("region", { name: "Tier changes" });
  await expect(changes.getByText(`No tier → ${name}`)).toBeVisible();
  await expect(changes.getByText(/Set by staff/)).toBeVisible();
  await expect(page.getByText(name).first()).toBeVisible();

  // Tier pricing: the promotion form offers the tier.
  await page.goto("/promotions/new");
  await expect(page.getByText("Membership tiers")).toBeVisible();
  await expect(page.getByRole("checkbox", { name })).toBeVisible();
});
