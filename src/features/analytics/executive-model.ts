import {
  addBusinessDays,
  businessDaysBetween,
  costChangeBp,
  isBusinessDate,
  type AnalyticsDimension,
  type AnalyticsResultDto,
} from "@supershop/shared";

/**
 * BIZ-08: the executive dashboard drills company → branch → category → product → its bills. The
 * state is the period and the path taken; every figure is asked of the reporting store, and the change against
 * the period before is worked out with the shared rule (basis points of the earlier figure).
 */
export interface ExecutiveState {
  readonly from: string;
  readonly to: string;
  readonly branchId: string;
  readonly categoryId: string;
  /** A product of the category: the figures are its own and the rows are the bills that sold it. */
  readonly variantId: string;
}

export type ExecutiveLevel = "company" | "branch" | "category";

const DEFAULT_DAYS = 30;
const BASIS_POINTS = 10_000;

export function defaultExecutivePeriod(today: string): { from: string; to: string } {
  const to = addBusinessDays(today, -1);
  return { from: addBusinessDays(to, 1 - DEFAULT_DAYS), to };
}

/** Reads the state from the address bar; a category needs its branch, a product its category. */
export function parseExecutive(
  params: Partial<Record<"from" | "to" | "branch" | "category" | "product", string>>,
  today: string,
): ExecutiveState {
  const period = defaultExecutivePeriod(today);
  const from = params.from && isBusinessDate(params.from) ? params.from : period.from;
  const to = params.to && isBusinessDate(params.to) ? params.to : period.to;
  const branchId = params.branch ?? "";
  const categoryId = branchId ? (params.category ?? "") : "";
  return {
    from: to < from ? period.from : from,
    to: to < from ? period.to : to,
    branchId,
    categoryId,
    variantId: categoryId ? (params.product ?? "") : "",
  };
}

/** The analytics level the rows come from (at a product they are bills, not analytics rows). */
export function executiveLevel(state: ExecutiveState): ExecutiveLevel {
  if (state.categoryId) return "category";
  if (state.branchId) return "branch";
  return "company";
}

/** What the rows of each level are. */
export const LEVEL_DIMENSION: Readonly<Record<ExecutiveLevel, AnalyticsDimension>> = {
  company: "branch",
  branch: "category",
  category: "product",
};

/** The same number of days just before the period (for "against the period before"). */
export function priorPeriod(from: string, to: string): { from: string; to: string } {
  const days = businessDaysBetween(from, to) + 1;
  return { from: addBusinessDays(from, -days), to: addBusinessDays(from, -1) };
}

/** True when a product is chosen: its bills replace the rows. */
export const showsBills = (state: ExecutiveState) => state.variantId !== "";

function filtersOf(state: ExecutiveState) {
  return {
    ...(state.branchId ? { branchIds: [state.branchId] } : {}),
    ...(state.categoryId ? { categoryIds: [state.categoryId] } : {}),
    ...(state.variantId ? { variantIds: [state.variantId] } : {}),
  };
}

/**
 * The `GET /sales` query for the product's bills in the period (the branch goes as X-Branch-Id);
 * each bill then says how much of the product it sold (`matched`).
 */
export function billsQuery(state: ExecutiveState) {
  return {
    variantId: state.variantId,
    from: state.from,
    to: state.to,
    status: "all",
  };
}

export const SALES_MEASURES = ["netOfReturnsPaisa", "qtyMilli", "marginPaisa", "marginBp"] as const;
export const BASKET_MEASURES = ["bills", "avgBasketPaisa", "avgItemsMilli"] as const;
const COST_MEASURES: readonly string[] = ["marginPaisa", "marginBp"];

export function salesMeasures(canSeeCost: boolean): string[] {
  return SALES_MEASURES.filter((measure) => canSeeCost || !COST_MEASURES.includes(measure));
}

/** Bills are counted per branch, not per category: baskets answer only the top two levels. */
export function hasBaskets(state: ExecutiveState): boolean {
  return executiveLevel(state) !== "category";
}

const ROW_LIMIT = 500;
/** Products: the biggest hundred; the workspace has the rest. */
const PRODUCT_LIMIT = 100;

/** The rows of the current level, biggest sales first. */
export function levelQuery(state: ExecutiveState, canSeeCost: boolean) {
  return {
    dataset: "sales" as const,
    measures: salesMeasures(canSeeCost),
    dimensions: [LEVEL_DIMENSION[executiveLevel(state)]],
    from: state.from,
    to: state.to,
    filters: filtersOf(state),
    sort: { key: "netOfReturnsPaisa", direction: "desc" as const },
    limit: executiveLevel(state) === "category" ? PRODUCT_LIMIT : ROW_LIMIT,
  };
}

/** Bills per branch for the company level, or the branch's own (no rows) below it. */
export function basketsQuery(state: ExecutiveState, range: { from: string; to: string }) {
  return {
    dataset: "baskets" as const,
    measures: [...BASKET_MEASURES],
    dimensions: executiveLevel(state) === "company" ? (["branch"] as const) : [],
    from: range.from,
    to: range.to,
    filters: state.branchId ? { branchIds: [state.branchId] } : {},
    sort: null,
    limit: ROW_LIMIT,
  };
}

/** The scope's totals for a range (the headline figures and the period before). */
export function totalsQuery(
  state: ExecutiveState,
  range: { from: string; to: string },
  canSeeCost: boolean,
) {
  return {
    dataset: "sales" as const,
    measures: salesMeasures(canSeeCost),
    dimensions: [],
    from: range.from,
    to: range.to,
    filters: filtersOf(state),
    sort: null,
    limit: 1,
  };
}

/** Net sales by day for the trend. */
export function trendQuery(state: ExecutiveState) {
  return {
    dataset: "sales" as const,
    measures: ["netOfReturnsPaisa"],
    dimensions: ["day" as const],
    from: state.from,
    to: state.to,
    filters: filtersOf(state),
    sort: { key: "day", direction: "asc" as const },
    limit: ROW_LIMIT,
  };
}

/** One step down: a branch, then one of its categories, then one of its products. */
export function drillInto(state: ExecutiveState, id: string): ExecutiveState {
  if (showsBills(state)) return state;
  const level = executiveLevel(state);
  if (level === "company") return { ...state, branchId: id, categoryId: "", variantId: "" };
  if (level === "branch") return { ...state, categoryId: id, variantId: "" };
  return { ...state, variantId: id };
}

/** Back up to a level of the path (the breadcrumbs). */
export function drillUp(state: ExecutiveState, level: ExecutiveLevel): ExecutiveState {
  if (level === "company") return { ...state, branchId: "", categoryId: "", variantId: "" };
  if (level === "branch") return { ...state, categoryId: "", variantId: "" };
  return { ...state, variantId: "" };
}

/** The company level of the same period (the drill-down switched off, OPS-05). */
export const companyOf = (state: ExecutiveState): ExecutiveState => drillUp(state, "company");

export function executiveParams(state: ExecutiveState): Record<string, string> {
  return {
    from: state.from,
    to: state.to,
    ...(state.branchId ? { branch: state.branchId } : {}),
    ...(state.categoryId ? { category: state.categoryId } : {}),
    ...(state.variantId ? { product: state.variantId } : {}),
  };
}

/** Change against the period before, in basis points; null when there was nothing before. */
export function changeBp(current: number | null, before: number | null): number | null {
  if (current === null || before === null) return null;
  return costChangeBp(before, current);
}

/** A row's part of the total, in basis points (the share column and its bar). */
export function shareBp(part: number | null, total: number | null): number | null {
  if (part === null || total === null || total <= 0) return null;
  return Math.round((part * BASIS_POINTS) / total);
}

type Values = AnalyticsResultDto["totals"];

/** A branch's bill figures by its id, from the baskets answer. */
export function basketsByBranch(result: AnalyticsResultDto | undefined): Map<string, Values> {
  return new Map(
    (result?.rows ?? []).flatMap((row) => {
      const id = row.keys.branch?.id;
      return id ? [[id, row.values] as const] : [];
    }),
  );
}

const TREND_MAX_DAYS = 400;

/**
 * The trend's columns, one per day of the period (a day without sales is an empty column), each
 * as a share of the busiest day, 0–100 (chart geometry).
 */
export function trendColumns(
  result: AnalyticsResultDto | undefined,
  from: string,
  to: string,
): { day: string; label: string; value: number; percent: number }[] {
  const byDay = new Map(
    (result?.rows ?? []).map((row) => [row.keys.day?.id ?? "", row.values.netOfReturnsPaisa ?? 0]),
  );
  const days = Math.min(TREND_MAX_DAYS, businessDaysBetween(from, to) + 1);
  const points = Array.from({ length: Math.max(0, days) }, (_, index) => {
    const day = addBusinessDays(from, index);
    return { day, label: day, value: byDay.get(day) ?? 0 };
  });
  const top = Math.max(0, ...points.map((point) => point.value));
  const PERCENT = 100;
  return points.map((point) => ({
    ...point,
    percent: top <= 0 ? 0 : Math.max(0, Math.round((point.value / top) * PERCENT)),
  }));
}
