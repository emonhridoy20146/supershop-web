/**
 * Route JavaScript budget (docs/05-design-system.md §11, D-229). Pure functions; the reading of
 * the build output lives in check-budgets.ts.
 *
 * A route's JavaScript is the gzipped first-load JavaScript the browser fetches to start it,
 * less the framework runtime (React DOM and the Next.js router), which every route of any
 * Next.js app shares and which this project does not control.
 */

export const KB = 1024;
/** 05 §11: back-office route JavaScript under 200 kB gzipped. */
export const DEFAULT_BUDGET_KB = 200;
/** A route that shrank this much below its allowance should have the allowance lowered. */
export const LOWER_SLACK_KB = 2;

export interface BudgetFile {
  readonly budgetKb: number;
  /** Routes measured over the budget when it was introduced, with the most they may weigh. */
  readonly allowances: Readonly<Record<string, number>>;
}

export interface RouteWeight {
  readonly route: string;
  readonly bytes: number;
}

export interface RouteVerdict {
  readonly route: string;
  readonly kb: number;
  readonly allowedKb: number;
}

export interface BudgetReport {
  /** Routes heavier than they may be: the build fails. */
  readonly over: readonly RouteVerdict[];
  /** Routes with an allowance that are now lighter: lower or drop the allowance. */
  readonly lighter: readonly RouteVerdict[];
  /** Allowances for routes that no longer exist. */
  readonly stale: readonly string[];
  /** Routes within the budget itself. */
  readonly withinBudget: number;
  readonly total: number;
}

/** kB are reported to one decimal place. */
const TENTHS = 10;

export const toKb = (bytes: number) => Math.round((bytes / KB) * TENTHS) / TENTHS;

/** Bytes of a route's first-load chunks that are not part of the framework runtime. */
export function routeBytes(
  chunks: readonly string[],
  framework: ReadonlySet<string>,
  sizeOf: (chunk: string) => number,
): number {
  return [...new Set(chunks)]
    .filter((chunk) => !framework.has(chunk))
    .reduce((sum, chunk) => sum + sizeOf(chunk), 0);
}

export function checkBudgets(weights: readonly RouteWeight[], file: BudgetFile): BudgetReport {
  const verdicts = weights.map((weight) => ({
    route: weight.route,
    kb: toKb(weight.bytes),
    allowedKb: file.allowances[weight.route] ?? file.budgetKb,
  }));
  const present = new Set(weights.map((weight) => weight.route));
  const byWeight = (a: RouteVerdict, b: RouteVerdict) => b.kb - a.kb;
  return {
    over: verdicts.filter((verdict) => verdict.kb > verdict.allowedKb).sort(byWeight),
    lighter: verdicts
      .filter(
        (verdict) =>
          verdict.route in file.allowances && verdict.kb <= verdict.allowedKb - LOWER_SLACK_KB,
      )
      .sort(byWeight),
    stale: Object.keys(file.allowances)
      .filter((route) => !present.has(route))
      .sort(),
    withinBudget: verdicts.filter((verdict) => verdict.kb <= file.budgetKb).length,
    total: verdicts.length,
  };
}

/**
 * The allowances after a measurement: they only ever go down. A route within the budget loses its
 * allowance; a lighter route gets its new weight (rounded up); a heavier route keeps its old one.
 * With `baseline`, every route over the budget is recorded as it is now (the first measurement).
 */
export function nextAllowances(
  weights: readonly RouteWeight[],
  file: BudgetFile,
  baseline = false,
): Record<string, number> {
  const entries = weights.flatMap((weight): [string, number][] => {
    const kb = Math.ceil(toKb(weight.bytes));
    if (kb <= file.budgetKb) return [];
    const current = file.allowances[weight.route];
    if (current === undefined) return baseline ? [[weight.route, kb]] : [];
    return [[weight.route, Math.min(current, kb)]];
  });
  return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
}
