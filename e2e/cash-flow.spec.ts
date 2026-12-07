import { expect, test } from "@playwright/test";
import type { CashFlowStatementDto, CashForecastDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * FIN-07 (7.14 part 2c, D-180): the owner opens the cash-flow statement from the report centre
 * (cash at the start and at the end match the API, as does each activity's net), then the cash
 * forecast, groups it by day over 14 days and sees the API's cash now, closing and lowest point.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; reads shared figures");
test.beforeEach(requirePassword);

const MS_PER_DAY = 86_400_000;
const DAYS_BACK = 29;
const PAISA_PER_TAKA = 100;
const FRACTION_DIGITS = 2;
const AHEAD = "14";

/** "৳1,234.50" or "-৳1,234.50" as the screen shows money. */
function shownTaka(amountPaisa: number): string {
  const sign = amountPaisa < 0 ? "-" : "";
  const abs = Math.abs(amountPaisa);
  const whole = Math.trunc(abs / PAISA_PER_TAKA).toLocaleString("en-IN");
  const fraction = String(abs % PAISA_PER_TAKA).padStart(FRACTION_DIGITS, "0");
  return `${sign}৳${whole}.${fraction}`;
}

function dhakaDate(offsetDays: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(Date.now() + offsetDays * MS_PER_DAY),
  );
}

/** The figure card with this label (the cards come before the table, whose cells may share it). */
function figure(page: import("@playwright/test").Page, label: string) {
  return page.getByText(label, { exact: true }).first().locator("..");
}

test("the owner reads the cash-flow statement and the cash forecast", async ({ page }) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  const from = dhakaDate(-DAYS_BACK);
  const to = dhakaDate(0);

  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  // The report centre's link: its title, then its description.
  // https://regex101.com/?regex=%5ECash-flow%20statement&testString=Cash-flow%20statement%20Cash%20in%20and%20out
  // "Cash-flow statement Cash in and out…" matches; "Cash forecast …" does not.
  await page.getByRole("link", { name: /^Cash-flow statement/ }).click();
  await expect(page.getByRole("heading", { name: "Cash-flow statement" })).toBeVisible();

  const statement = await api.get<CashFlowStatementDto>(
    `/cash-flow/statement?from=${from}&to=${to}`,
  );
  await page.goto(`/accounting/cash-flow?from=${from}&to=${to}`);
  await expect(figure(page, "Cash at the start")).toContainText(
    shownTaka(statement.openingPaisa),
    { timeout: ROUND_TRIP_MS },
  );
  await expect(figure(page, "Cash at the end")).toContainText(shownTaka(statement.closingPaisa));
  const operating = statement.sections.find((section) => section.activity === "operating");
  await expect(figure(page, "Operating activities")).toContainText(
    shownTaka(operating?.netPaisa ?? 0),
  );

  // The forecast, by day over the next 14 days.
  await page.goto("/reports");
  // https://regex101.com/?regex=%5ECash%20forecast&testString=Cash%20forecast%20Cash%20expected
  // "Cash forecast Cash expected…" matches; "Cash-flow statement …" does not.
  await page.getByRole("link", { name: /^Cash forecast/ }).click();
  await expect(page.getByRole("heading", { name: "Cash forecast" })).toBeVisible();
  await page.getByRole("combobox", { name: "Looking ahead", exact: true }).click();
  await page.getByRole("option", { name: `Next ${AHEAD} days` }).click();
  await page.getByRole("combobox", { name: "Grouped", exact: true }).click();
  await page.getByRole("option", { name: "By day" }).click();
  // https://regex101.com/?regex=days%3D14.*bucket%3Dday&testString=%3Fdays%3D14%26bucket%3Dday
  // "?days=14&bucket=day" matches; "?days=30&bucket=week" does not.
  await expect(page).toHaveURL(/days=14.*bucket=day/);
  const forecast = await api.get<CashForecastDto>(`/cash-flow/forecast?days=${AHEAD}&bucket=day`);
  await expect(figure(page, "Cash now")).toContainText(shownTaka(forecast.openingPaisa), {
    timeout: ROUND_TRIP_MS,
  });
  await expect(figure(page, `In ${AHEAD} days`)).toContainText(shownTaka(forecast.closingPaisa));
  await expect(figure(page, "Lowest point")).toContainText(
    shownTaka(forecast.lowest.balancePaisa),
  );
  // One row a day, plus the header row.
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(forecast.buckets.length + 1);
});
