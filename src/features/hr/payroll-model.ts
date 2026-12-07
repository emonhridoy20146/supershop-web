import {
  isDeductionCode,
  paisa,
  payTotals,
  type Paisa,
  type PayLineCode,
  type PayLineDto,
  type PayrollRunStatus,
  type SalaryPaymentMethod,
  type SeparationType,
} from "@supershop/shared";

export const PAY_LINE_LABELS: Readonly<Record<PayLineCode, string>> = {
  basic: "Basic",
  house_rent: "House rent",
  medical: "Medical",
  conveyance: "Conveyance",
  other: "Other allowance",
  overtime: "Overtime",
  commission: "Commission",
  festival_bonus: "Festival bonus",
  absence: "Absence",
  unpaid_leave: "Unpaid leave",
  unpaid_salary: "Salary not yet paid",
  leave_encashment: "Leave not taken",
  service_benefit: "Service benefit",
  notice_pay: "Pay in lieu of notice",
  adjustment_earning: "Adjustment",
  deduction: "Deduction",
  advance: "Advance recovery",
  notice_shortfall: "Notice not served",
  adjustment_deduction: "Adjustment",
  maternity_leave: "Maternity leave",
  maternity_benefit: "Maternity benefit",
  income_tax: "Income tax (TDS)",
};

export const RUN_STATUS_LABELS: Readonly<Record<PayrollRunStatus, string>> = {
  draft: "Draft",
  approved: "Approved",
  paid: "Paid",
  cancelled: "Cancelled",
};

export const SEPARATION_LABELS: Readonly<Record<SeparationType, string>> = {
  resignation: "Resignation",
  termination: "Termination",
  dismissal: "Dismissal",
  retirement: "Retirement",
  death: "Death",
};

export const PAY_METHOD_LABELS: Readonly<Record<SalaryPaymentMethod, string>> = {
  cash: "Cash",
  bank: "Bank transfer",
  mfs: "Mobile wallet",
};

/** "December 2026" from `2026-12`. */
export function periodLabel(period: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${period}-01T00:00:00Z`));
}

/** The month before the one a business date falls in (`YYYY-MM`): the usual month to run. */
export function lastMonth(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

export interface PayslipSection {
  readonly title: "Earnings" | "Deductions";
  readonly lines: readonly {
    readonly key: string;
    readonly label: string;
    readonly amountPaisa: Paisa;
  }[];
  readonly totalPaisa: Paisa;
}

/**
 * A payslip as printed: earnings (absence and unpaid leave show as minus) and deductions as
 * positive figures, each with its total — the same totals as the shared payTotals.
 */
export function payslipSections(lines: readonly PayLineDto[]): {
  earnings: PayslipSection;
  deductions: PayslipSection;
  netPaisa: Paisa;
} {
  const totals = payTotals(lines);
  const row = (line: PayLineDto, index: number, sign: 1 | -1) => ({
    key: line.id ?? `${line.code}-${index}`,
    label: line.label || PAY_LINE_LABELS[line.code],
    amountPaisa: paisa(sign * line.amountPaisa),
  });
  return {
    earnings: {
      title: "Earnings",
      lines: lines.flatMap((line, index) =>
        isDeductionCode(line.code) ? [] : [row(line, index, 1)],
      ),
      totalPaisa: totals.grossPaisa,
    },
    deductions: {
      title: "Deductions",
      lines: lines.flatMap((line, index) =>
        isDeductionCode(line.code) ? [row(line, index, -1)] : [],
      ),
      totalPaisa: totals.deductionsPaisa,
    },
    netPaisa: totals.netPaisa,
  };
}

/** Whether a line was added by hand (and can be taken off while the run is a draft). */
export function isAdjustment(line: PayLineDto): boolean {
  return line.code === "adjustment_earning" || line.code === "adjustment_deduction";
}
