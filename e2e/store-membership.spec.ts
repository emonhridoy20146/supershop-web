import { expect, test, type Page } from "@playwright/test";
import type { StoreBranchDto } from "@supershop/shared";
import {
  apiLogMark,
  productWithStock,
  requirePassword,
  signIn,
  smsCodeAfter,
  uuidv7,
} from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.19 on 7.6 and 7.9 (MKT-01, ONL-18): a shopper given a membership level sees it on My
 * account (its points rate, benefits and validity), follows "See every level" to the public
 * membership page, which a guest can open too; at checkout the courier choice names the
 * branch's fees, and once the branch stops shipping by courier the choice is greyed out.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the branch settings are shared");
test.beforeEach(requirePassword);

const PHONE_DIGITS = 7;
const SPEND_PAISA = 90_000_000;
const ONE_AND_HALF_BP = 15_000;
const INSIDE_PAISA = 6_000;
const OUTSIDE_PAISA = 12_000;
const MS_PER_DAY = 86_400_000;
const VALID_DAYS = 365;
/**
 * The courier choice at checkout: "Courier ৳60.00 in Bogura…" matches, "Home delivery" does not.
 * https://regex101.com/?regex=%5ECourier&testString=Courier%20%E0%A7%B360.00%20in%20Bogura
 */
const COURIER_CHOICE = /^Courier/;
const COURIER_SETTINGS = [
  "online.couriers",
  "online.courierFeeInsidePaisa",
  "online.courierFeeOutsidePaisa",
  "online.courierHomeDistrict",
] as const;

interface TierDto {
  readonly id: string;
  readonly name: string;
  readonly rank: number;
  readonly minSpendPaisa: number;
  readonly earnMultiplierBp: number;
  readonly benefits: string | null;
}

/** Signs a new shopper in with the code from the development SMS log. */
async function shopperSignIn(shopper: Page, phone: string) {
  await shopper.goto("/sign-in?next=%2Fmy-account");
  await shopper.getByLabel("Mobile number").fill(phone);
  const from = apiLogMark();
  await shopper.getByRole("button", { name: "Send me a code" }).click();
  await expect(shopper.getByRole("heading", { name: "Enter the code" })).toBeVisible();
  await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
  await shopper.getByRole("button", { name: "Sign in" }).click();
  await shopper.waitForURL((url) => url.pathname === "/my-account", { timeout: ROUND_TRIP_MS });
}

test("a member sees their level, every level, and the courier offer", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, branchId } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now());
  const tierName = `E2E Diamond ${stamp}`;
  const phone = `0178${stamp.slice(-PHONE_DIGITS)}`;

  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.couriers", { value: ["pathao"], branchId });
  await api.put("/settings/online.courierFeeInsidePaisa", { value: INSIDE_PAISA, branchId });
  await api.put("/settings/online.courierFeeOutsidePaisa", { value: OUTSIDE_PAISA, branchId });
  await api.put("/settings/online.courierHomeDistrict", { value: "Bogura", branchId });

  // A level above every other, so no real customer reaches it.
  const active = await api.get<TierDto[]>("/tiers?active=active&pageSize=100");
  const rank = Math.max(0, ...active.map((tier) => tier.rank)) + 1;
  const tier = await api.post<TierDto>("/tiers", {
    id: uuidv7(),
    name: tierName,
    rank,
    minSpendPaisa: SPEND_PAISA,
    earnMultiplierBp: ONE_AND_HALF_BP,
    benefits: "Free home delivery\nEarly sale access",
  });

  const shopperContext = await browser.newContext();
  const guestContext = await browser.newContext();
  try {
    const shopper = await shopperContext.newPage();
    await shopperSignIn(shopper, phone);
    const [customer] = await api.get<{ id: string }[]>(`/customers?q=${phone}&pageSize=1`);
    if (!customer) throw new Error("Signing in made no customer");
    const validUntil = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
      new Date(Date.now() + VALID_DAYS * MS_PER_DAY),
    );
    await api.put(`/tiers/customers/${customer.id}`, {
      tierId: tier.id,
      validUntil,
      reason: "E2E membership card",
    });

    // My account: the level, its rate, benefits and validity.
    await shopper.reload();
    const card = shopper.locator("div").filter({
      has: shopper.getByText("Membership", { exact: true }),
      hasText: tierName,
    });
    await expect(card.last()).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(card.last().getByText("1.5× points")).toBeVisible();
    await expect(card.last().getByText("Early sale access")).toBeVisible();
    await expect(card.last().getByText("Valid until", { exact: false })).toBeVisible();
    // The top level has nothing above it, so no progress bar.
    await expect(shopper.getByRole("progressbar")).toHaveCount(0);

    // Every level, from the card.
    await shopper.getByRole("link", { name: "See every level" }).click();
    await expect(shopper.getByRole("heading", { name: "Membership", exact: true })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    const level = shopper
      .getByRole("list", { name: "Membership levels" })
      .getByRole("listitem")
      .filter({ hasText: tierName });
    await expect(level.getByText("From ৳9,00,000.00 spent")).toBeVisible();
    await expect(level.getByText("Free home delivery")).toBeVisible();

    // The page is public: a guest sees the same level.
    const guest = await guestContext.newPage();
    await guest.goto("/membership");
    await expect(guest.getByRole("list", { name: "Membership levels" })).toContainText(tierName, {
      timeout: FIRST_LOAD_MS,
    });

    // Checkout: the courier choice names the branch's fees.
    const branches = await api.get<StoreBranchDto[]>("/store/branches");
    const branchName = branches.find((branch) => branch.id === branchId)?.name ?? "";
    const [product] = await api.get<{ slug: string }[]>(
      `/products?q=${encodeURIComponent(name)}&pageSize=1`,
    );
    await shopper.goto(`/p/${product?.slug ?? ""}`);
    const choose = shopper.getByRole("heading", { name: "Choose your shop" });
    if (await choose.isVisible().catch(() => false))
      await shopper.getByRole("button").filter({ hasText: branchName }).first().click();
    await shopper
      .getByRole("button", { name: `Add ${name} to the cart` })
      .first()
      .click();
    await shopper.goto("/checkout");
    const courier = shopper.getByRole("radio", { name: COURIER_CHOICE });
    await expect(courier).toBeEnabled({ timeout: FIRST_LOAD_MS });
    await expect(shopper.getByText("৳60.00 in Bogura, ৳120.00 elsewhere")).toBeVisible();

    // The branch stops shipping by courier: the choice is greyed out.
    await api.put("/settings/online.couriers", { value: [], branchId });
    await shopper.reload();
    await expect(shopper.getByRole("radio", { name: COURIER_CHOICE })).toBeDisabled({
      timeout: FIRST_LOAD_MS,
    });
    await expect(shopper.getByText("Not offered by this shop", { exact: true })).toBeVisible();
  } finally {
    await shopperContext.close();
    await guestContext.close();
    await Promise.all(
      COURIER_SETTINGS.map((key) => api.delete(`/settings/${key}?branchId=${branchId}`)),
    );
    await api.patch(`/tiers/${tier.id}`, {
      name: tier.name,
      rank: tier.rank,
      minSpendPaisa: tier.minSpendPaisa,
      earnMultiplierBp: tier.earnMultiplierBp,
      benefits: tier.benefits,
      isActive: false,
    });
  }
});
