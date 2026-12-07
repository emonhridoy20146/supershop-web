import {
  addPaisa,
  CASH_FLOW_ACTIVITY_LABELS,
  CASH_FORECAST_SOURCE_LABELS,
  CASH_FORECAST_SOURCES,
  paisa,
  type CashFlowActivity,
  type CashFlowLineDto,
  type CashFlowStatementDto,
  type CashForecastBucketDto,
  type CashForecastSource,
  type Paisa,
} from "@supershop/shared";

/** FIN-07: the cash-flow statement's rows and the cash forecast's choices and totals. */

export interface CashFlowRow extends CashFlowLineDto {
  readonly activity: CashFlowActivity;
  readonly activityLabel: string;
}

/** Every line, under its activity, in the statement's order. */
export function statementRows(statement: CashFlowStatementDto): CashFlowRow[] {
  return statement.sections.flatMap((section) =>
    section.lines.map((line) => ({
      ...line,
      activity: section.activity,
      activityLabel: CASH_FLOW_ACTIVITY_LABELS[section.activity],
    })),
  );
}

/** A section's net, or nothing when the statement has no such section. */
export function sectionNet(statement: CashFlowStatementDto, activity: CashFlowActivity): Paisa {
  return paisa(statement.sections.find((section) => section.activity === activity)?.netPaisa ?? 0);
}

export const FORECAST_DAY_CHOICES = ["7", "14", "30", "60", "90", "180"] as const;
export type ForecastDays = (typeof FORECAST_DAY_CHOICES)[number];
export const DEFAULT_FORECAST_DAYS: ForecastDays = "30";

export function forecastDaysOf(value: string | null | undefined): ForecastDays {
  return FORECAST_DAY_CHOICES.find((choice) => choice === value) ?? DEFAULT_FORECAST_DAYS;
}

export const FORECAST_BUCKETS = ["week", "day"] as const;
export type ForecastBucket = (typeof FORECAST_BUCKETS)[number];
export const FORECAST_BUCKET_LABELS: Readonly<Record<ForecastBucket, string>> = {
  week: "By week",
  day: "By day",
};

export function forecastBucketOf(value: string | null | undefined): ForecastBucket {
  return FORECAST_BUCKETS.find((choice) => choice === value) ?? "week";
}

export interface SourceAmount {
  readonly source: CashForecastSource;
  readonly label: string;
  readonly amountPaisa: Paisa;
}

/** The sources with an amount, in the shared order. */
export function sourceAmounts(
  amounts: Readonly<Partial<Record<CashForecastSource, number>>>,
): SourceAmount[] {
  return CASH_FORECAST_SOURCES.flatMap((source) => {
    const amount = amounts[source] ?? 0;
    return amount === 0
      ? []
      : [{ source, label: CASH_FORECAST_SOURCE_LABELS[source], amountPaisa: paisa(amount) }];
  });
}

const total = (amounts: Readonly<Partial<Record<CashForecastSource, number>>>): Paisa =>
  addPaisa(...Object.values(amounts).map((amount) => paisa(amount)));

/** What comes in and goes out in a bucket. */
export function bucketTotals(bucket: CashForecastBucketDto): {
  readonly inPaisa: Paisa;
  readonly outPaisa: Paisa;
} {
  return { inPaisa: total(bucket.inflows), outPaisa: total(bucket.outflows) };
}
