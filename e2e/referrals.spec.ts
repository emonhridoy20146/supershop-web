import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.6 web part of 7.18 (MKT-07, D-168): a customer's referral code, a new customer recorded
 * as referred by that code, the referrals list with a cancel, and the programme's settings.
 */
test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

test("referral code, record a referral, cancel it", async ({ page }) => {
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  await api.put("/settings/loyalty.referralEnabled", { value: true });
  try {
    const referrer = await api.post<{ id: string; name: string }>("/customers", {
      id: uuidv7(),
      name: `E2E referrer ${stamp}`,
      phone: `019${String(stamp).slice(-8)}`,
    });
    const newcomer = await api.post<{ id: string; name: string }>("/customers", {
      id: uuidv7(),
      name: `E2E newcomer ${stamp}`,
      phone: `015${String(stamp).slice(-8)}`,
    });

    // The referrer's code, made when first shown.
    await page.goto(`/customers/${referrer.id}?tab=referrals`);
    const codeCard = page.getByRole("region", { name: "Referral code" });
    await expect(codeCard.getByText("0 referred · 0 rewarded")).toBeVisible();
    const code = (await codeCard.locator("p.font-mono").textContent())?.trim() ?? "";
    expect(code).toMatch(/^[A-Z0-9]{4,12}$/);

    // The newcomer names them by code.
    await page.goto(`/customers/${newcomer.id}?tab=referrals`);
    await page.getByRole("button", { name: "Record who referred them" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Record referral" }).click();
    await expect(dialog.getByText("Type the referral code the customer gave")).toBeVisible();
    await dialog.getByRole("textbox", { name: "Referral code" }).fill("NOSUCH99");
    await dialog.getByRole("button", { name: "Record referral" }).click();
    await expect(dialog.getByText("No active customer has this code")).toBeVisible();
    await dialog.getByRole("textbox", { name: "Referral code" }).fill(code.toLowerCase());
    await dialog.getByRole("button", { name: "Record referral" }).click();
    await expect(
      page.getByText(`${newcomer.name} recorded as referred by ${referrer.name}`),
    ).toBeVisible();
    const mine = page.getByRole("list", { name: "Referrals" });
    await expect(mine.getByText(`Referred by ${referrer.name}`)).toBeVisible();
    await expect(mine.getByText("Waiting for a qualifying purchase")).toBeVisible();
    await expect(page.getByRole("button", { name: "Record who referred them" })).toBeHidden();

    // The list, and a cancel with a reason.
    await page.goto("/marketing/referrals");
    await expect(page.getByRole("heading", { name: "Referrals" })).toBeVisible();
    await expect(page.getByText(newcomer.name).filter({ visible: true }).first()).toBeVisible();
    // On wide screens from the list; on phones the card opens the customer's referrals.
    const cancelButton = page
      .getByRole("button", { name: `Cancel the referral of ${newcomer.name}`, exact: true })
      .filter({ visible: true });
    if ((await cancelButton.count()) === 0) {
      await page.getByRole("button", { name: new RegExp(newcomer.name) }).click();
      await page.waitForURL(new RegExp(`/customers/${newcomer.id}\\?tab=referrals`));
    }
    await cancelButton.click();
    const confirm = page.getByRole("dialog");
    await confirm.getByRole("textbox").fill("Same household");
    await confirm.getByRole("button", { name: "Cancel referral" }).click();
    await expect(page.getByText("Referral cancelled")).toBeVisible();
    await expect(page.getByText("Same household").filter({ visible: true }).first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: `Cancel the referral of ${newcomer.name}` }),
    ).toHaveCount(0);

    // The programme's rules sit with loyalty.
    await page.goto("/settings/rules");
    await expect(page.getByRole("heading", { name: "Loyalty and referrals" })).toBeVisible();
    await expect(page.getByText("Referral programme", { exact: true })).toBeVisible();
  } finally {
    await api.put("/settings/loyalty.referralEnabled", { value: false });
  }
});
