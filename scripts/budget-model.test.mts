import { describe, expect, it } from "vitest";
import {
  checkBudgets,
  DEFAULT_BUDGET_KB,
  KB,
  LOWER_SLACK_KB,
  nextAllowances,
  routeBytes,
  toKb,
} from "./budget-model.mts";

const BUDGET = DEFAULT_BUDGET_KB;
const FRAMEWORK_KB = 128;
const SHELL_KB = 120;
const PAGE_KB = 50;
const LIGHT_KB = SHELL_KB + PAGE_KB;
const HEAVY_ALLOWANCE = BUDGET + PAGE_KB;
const HEAVY_KB = HEAVY_ALLOWANCE - LOWER_SLACK_KB - 1;
const SLIM_ALLOWANCE = BUDGET + PAGE_KB + PAGE_KB;
const SLIM_KB = SLIM_ALLOWANCE - 1;
const GONE_ALLOWANCE = BUDGET + SHELL_KB;
const HALF = 0.5;
const HALF_KB_IN_BYTES = KB * HALF;

const SIZES: Record<string, number> = {
  framework: FRAMEWORK_KB * KB,
  shell: SHELL_KB * KB,
  page: PAGE_KB * KB,
};
const sizeOf = (chunk: string) => SIZES[chunk] ?? 0;
const FRAMEWORK = new Set(["framework"]);

describe("routeBytes", () => {
  it("leaves out the framework runtime and counts a shared chunk once", () => {
    expect(routeBytes(["framework", "shell", "page", "shell"], FRAMEWORK, sizeOf)).toBe(
      LIGHT_KB * KB,
    );
  });
});

describe("checkBudgets", () => {
  const file = {
    budgetKb: BUDGET,
    allowances: { "/heavy": HEAVY_ALLOWANCE, "/gone": GONE_ALLOWANCE, "/slim": SLIM_ALLOWANCE },
  };
  const weights = [
    { route: "/light", bytes: LIGHT_KB * KB },
    { route: "/over", bytes: (BUDGET + 1) * KB },
    { route: "/heavy", bytes: HEAVY_KB * KB },
    { route: "/slim", bytes: SLIM_KB * KB },
  ];

  it("fails a route over the budget or over its allowance, heaviest first", () => {
    const report = checkBudgets(
      [
        { route: "/light", bytes: LIGHT_KB * KB },
        { route: "/over", bytes: (BUDGET + 1) * KB },
        { route: "/heavy", bytes: SLIM_ALLOWANCE * KB },
      ],
      { budgetKb: BUDGET, allowances: { "/heavy": HEAVY_ALLOWANCE } },
    );
    expect(report.over.map((verdict) => verdict.route)).toEqual(["/heavy", "/over"]);
    expect(report.over[1]).toEqual({ route: "/over", kb: BUDGET + 1, allowedKb: BUDGET });
  });

  it("reports routes that got lighter than their allowance and allowances for gone routes", () => {
    const report = checkBudgets(weights, file);
    // /heavy is past the slack below its allowance; /slim is within it.
    expect(report.lighter.map((verdict) => verdict.route)).toEqual(["/heavy"]);
    expect(report.stale).toEqual(["/gone"]);
    expect(report.withinBudget).toBe(1);
    expect(report.total).toBe(weights.length);
  });
});

describe("nextAllowances", () => {
  const file = {
    budgetKb: BUDGET,
    allowances: { "/a": SLIM_ALLOWANCE, "/b": HEAVY_ALLOWANCE, "/c": HEAVY_ALLOWANCE },
  };

  it("only ever lowers: lighter routes take their weight, heavier keep theirs, fit ones drop out", () => {
    const next = nextAllowances(
      [
        { route: "/a", bytes: HEAVY_KB * KB + HALF_KB_IN_BYTES },
        { route: "/b", bytes: SLIM_KB * KB },
        { route: "/c", bytes: LIGHT_KB * KB },
        { route: "/new", bytes: SLIM_KB * KB },
      ],
      file,
    );
    expect(next).toEqual({ "/a": HEAVY_KB + 1, "/b": HEAVY_ALLOWANCE });
  });

  it("records every route over the budget on the first measurement", () => {
    expect(nextAllowances([{ route: "/new", bytes: SLIM_KB * KB }], file, true)).toEqual({
      "/new": SLIM_KB,
    });
  });

  it("rounds to a tenth of a kB", () => {
    expect(toKb(KB + HALF_KB_IN_BYTES)).toBe(1 + HALF);
  });
});
