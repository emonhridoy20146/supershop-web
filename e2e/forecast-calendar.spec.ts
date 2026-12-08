import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";

/**
 * 7.E16 on API c570331 (BIZ-11, BIZ-12, D-214): the planner adds the standard Bangladesh calendar
 * (switched off for review), adds an Eid on the Hijri calendar with a build-up, confirms its dates
 * after the moon sighting and takes them back, enters this year's dates for a Puja-style event the
 * calendar asks for, and sets the lift the forecast gives a planned promotion, from the calendar
 * and from the promotion's page. Someone who may only look reads the calendar without buttons.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");
test.beforeEach(requirePassword);

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const LONG_TEST_MS = 240_000;
const RADIX_36 = 36;
const PROMOTION_START_DAYS = 20;
const PROMOTION_DAYS = 2;
const PERCENT_BP = 500;
const DAY_MS = 86_400_000;
const EID_LAST_OFFSET = 2;
const PUJA_DAYS = 5;
const PUJA_BP = 3_000;
const YEAR_DIGITS = 4;
const DATE_LENGTH = 10;
/**
 * The toast after adding the standard calendar, the first time or again:
 * "Added 7 events, switched off for review" and "Those events were already added" match,
 * "Not saved. Try again." does not.
 * https://regex101.com/?regex=%5E(Added%20%5Cd%2B%20events%3F%7CThose%20events%20were%20already%20added)&testString=Added%207%20events%2C%20switched%20off%20for%20review
 */
const STANDARD_ADDED = /^(Added \d+ events?|Those events were already added)/u;
/**
 * A Hijri cycle on the dates tab: "1448 AH" matches, "2027" does not.
 * https://regex101.com/?regex=%5Cd%7B4%7D%20AH&testString=1448%20AH
 */
const HIJRI_CYCLE = /\d{4} AH/u;

/** A business date (YYYY-MM-DD) moved by whole days. */
function addBusinessDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, DATE_LENGTH);
}

/** Today in Dhaka. */
function businessToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
}

test("forecast calendar: standard events, Hijri dates confirmed, Puja dates, promotion lift", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const stamp = Date.now().toString(RADIX_36);
  const today = businessToday();

  // The standard calendar: added switched off (or already there from an earlier run).
  await page.goto("/analytics/events");
  await expect(page.getByRole("heading", { name: "Forecast events" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "Add the standard calendar" }).click();
  const standard = page.getByRole("dialog", { name: "Add the standard calendar" });
  await expect(standard.getByText("Ramadan · +25%")).toBeVisible();
  await expect(standard.getByRole("switch", { name: "Switch them on now" })).not.toBeChecked();
  await standard.getByRole("button", { name: "Add the events" }).click();
  await expect(page.getByText(STANDARD_ADDED)).toBeVisible({ timeout: ROUND_TRIP_MS });

  // An Eid on 1 Shawwal, three days, with a five-day build-up; a 0-day length is refused.
  const eidName = `E2E Eid ${stamp}`;
  await page.getByRole("link", { name: "New event" }).first().click();
  await expect(page.getByRole("heading", { name: "New forecast event" })).toBeVisible();
  await page.getByLabel("Name").fill(eidName);
  await page.getByLabel("Falls").click();
  await page.getByRole("option", { name: "Every Hijri year" }).click();
  await expect(page.getByLabel("First day")).toHaveCount(0);
  await page.getByLabel("Hijri month").click();
  await page.getByRole("option", { name: "Shawwal" }).click();
  await page.getByLabel("Days it lasts").fill("0");
  await page.getByLabel("Change in demand (%)").fill("-30");
  await page.getByLabel("Build-up days").fill("5");
  await page.getByLabel("Change on the day before (%)").fill("50");
  await page.getByRole("button", { name: "Add the event" }).click();
  await expect(page.getByText("From 1 to 60 days").first()).toBeVisible();
  await page.getByLabel("Days it lasts").fill("3");
  await page.getByRole("button", { name: "Add the event" }).click();
  await expect(page.getByRole("heading", { name: eidName })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("From 1 Shawwal · 3 days · every Hijri year")).toBeVisible();
  await expect(page.getByText("5 days building to +50%")).toBeVisible();

  // Its dates: expected from the Hijri calendar, confirmed after the moon sighting, taken back.
  await page.getByRole("tab", { name: "Dates" }).click();
  const coming = page.getByRole("list", { name: "Coming dates" });
  await expect(coming).toContainText("Expected", { timeout: FIRST_LOAD_MS });
  await expect(coming).toContainText(HIJRI_CYCLE);
  await expect(page.getByText("None yet.")).toBeVisible();
  await coming.getByRole("button", { name: "Confirm the dates" }).first().click();
  const confirm = page.getByRole("dialog");
  const firstDay = await confirm.getByLabel("First day").inputValue();
  await confirm.getByLabel("Last day").fill(addBusinessDays(firstDay, -1));
  await confirm.getByRole("button", { name: "Confirm the dates" }).click();
  await expect(confirm.getByText("The event ends before it starts")).toBeVisible();
  await confirm.getByLabel("Last day").fill(addBusinessDays(firstDay, EID_LAST_OFFSET));
  await confirm.getByLabel("Note").fill("Moon sighted on the evening of 29 Ramadan");
  await confirm.getByRole("button", { name: "Confirm the dates" }).click();
  const confirmed = page.getByRole("list", { name: "Confirmed dates" });
  await expect(confirmed).toContainText("Moon sighted", { timeout: ROUND_TRIP_MS });
  await expect(coming).toContainText("Confirmed");
  await confirmed.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("None yet.")).toBeVisible({ timeout: ROUND_TRIP_MS });

  // A Puja-style event: the calendar asks for this year's dates, which are then entered.
  const pujaName = `E2E Puja ${stamp}`;
  await api.post<{ id: string }>("/forecasting/events", {
    id: uuidv7(),
    name: pujaName,
    kind: "festival",
    recurrence: "dated",
    lengthDays: PUJA_DAYS,
    upliftBp: PUJA_BP,
  });
  const promotion = await api.post<{ id: string; name: string }>("/promotions", {
    id: uuidv7(),
    name: `E2E forecast promotion ${stamp}`,
    config: { type: "percent", percentBp: PERCENT_BP },
    startsAt: new Date(Date.now() + PROMOTION_START_DAYS * DAY_MS).toISOString(),
    endsAt: new Date(Date.now() + (PROMOTION_START_DAYS + PROMOTION_DAYS) * DAY_MS).toISOString(),
    appliesToAll: true,
  });
  await page.goto("/analytics/events/calendar");
  await expect(page.getByRole("heading", { name: "Event calendar" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const year = today.slice(0, YEAR_DIGITS);
  const enter = page.getByRole("button", { name: `Enter the dates: ${pujaName} ${year}` });
  await enter.click({ timeout: FIRST_LOAD_MS });
  const pujaDates = page.getByRole("dialog");
  // Dates outside the year are refused; today is always inside it.
  await pujaDates.getByLabel("First day").fill(`${Number(year) + 1}-01-02`);
  await pujaDates.getByLabel("Last day").fill(`${Number(year) + 1}-01-03`);
  await pujaDates.getByRole("button", { name: "Confirm the dates" }).click();
  await expect(pujaDates.getByText(`Choose a date in ${year}`)).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await pujaDates.getByLabel("First day").fill(today);
  await pujaDates.getByLabel("Last day").fill(today);
  await pujaDates.getByRole("button", { name: "Confirm the dates" }).click();
  await expect(enter).toHaveCount(0, { timeout: ROUND_TRIP_MS });
  await expect(page.getByRole("link", { name: pujaName, exact: true })).toBeVisible();

  // The promotion's lift: learnt until set, then set from the calendar.
  const promotions = page.getByRole("list", { name: "Promotions" });
  const row = promotions.getByRole("listitem").filter({ hasText: promotion.name });
  await expect(row).toContainText("Learnt from past promotions");
  await row.getByRole("button", { name: "Set the lift" }).click();
  const lift = page.getByRole("dialog", { name: `Forecast lift: ${promotion.name}` });
  await lift.getByLabel("Lift (%)").fill("900");
  await lift.getByRole("button", { name: "Save the lift" }).click();
  await expect(lift.getByText("At most 500 %")).toBeVisible();
  await lift.getByLabel("Lift (%)").fill("35");
  await lift.getByRole("button", { name: "Save the lift" }).click();
  await expect(row).toContainText("+35% (set)", { timeout: ROUND_TRIP_MS });

  // The promotion's page shows it and can clear it back to learnt.
  await page.goto(`/promotions/${promotion.id}`);
  await expect(page.getByText("+35% (set)")).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.getByRole("button", { name: "Set the forecast lift" }).click();
  const clear = page.getByRole("dialog");
  await clear.getByLabel("Lift (%)").fill("");
  await clear.getByRole("button", { name: "Save the lift" }).click();
  await expect(page.getByText("Learnt from past promotions")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // Someone who may only look: the calendar without buttons.
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id;
  if (!branchId) throw new Error("The owner has no branch");
  const viewer = await staffMember(browser, page, branchId, {
    roleKey: "e2e-forecast-viewer",
    permissions: ["forecast.view"],
    label: "Forecast viewer",
  });
  await viewer.page.goto("/analytics/events/calendar");
  await expect(viewer.page.getByRole("heading", { name: "Event calendar" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(viewer.page.getByRole("link", { name: pujaName, exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(viewer.page.getByRole("button", { name: "Set the lift" })).toHaveCount(0);
  await viewer.page.context().close();

  // Not left running for other tests.
  await api.post(`/promotions/${promotion.id}/deactivate`, {});
});
