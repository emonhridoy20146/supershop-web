import {
  formatPercentBp,
  KPI_BRANCH_SUBJECTS,
  KPI_KEY_KINDS,
  KPI_SUBJECT_KEYS,
  milliQty,
  paisa,
  parseQty,
  type KpiKey,
  type KpiPeriod,
  type KpiProgressDto,
  type KpiStatus,
  type KpiSubject,
  type Paisa,
} from "@supershop/shared";
import { readPercentBp } from "@/features/settings/config-fields";
import type { Tone } from "./insights-model";
import { formatQtyGrouped } from "@/features/reports/report-cells";

/**
 * BIZ-10: KPI targets. A target is typed in the KPI's own unit — taka, a percentage, a count or a
 * quantity — and stored as the integer the API keeps (paisa, basis points, a count, milli-units).
 */

export const KPI_SUBJECT_LABELS: Readonly<Record<KpiSubject, string>> = {
  business: "The whole business",
  branch: "A branch",
  category: "A category",
  staff: "A staff member",
  supplier: "A supplier",
  warehouse: "A warehouse",
};

export const KPI_PERIOD_LABELS: Readonly<Record<KpiPeriod, string>> = {
  day: "A day",
  week: "A week (Saturday to Friday)",
  month: "A month",
  quarter: "A quarter",
  year: "A year",
};

export const KPI_STATUS_BADGES: Readonly<Record<KpiStatus, { label: string; tone: Tone }>> = {
  on_track: { label: "On track", tone: "success" },
  at_risk: { label: "At risk", tone: "warning" },
  behind: { label: "Behind", tone: "destructive" },
  met: { label: "Met", tone: "success" },
  missed: { label: "Missed", tone: "neutral" },
};

const BP_PER_PERCENT = 100;
const FULL_PERCENT = 100;
const DEFAULT_ALERT_BP = 9_000;
const ALERT_MIN_BP = 1_000;
const ALERT_MAX_BP = 10_000;

/** A progress bar's width, 0–100. */
export function progressWidth(progressBp: number | null): number {
  if (progressBp === null) return 0;
  return Math.max(0, Math.min(FULL_PERCENT, Math.round(progressBp / BP_PER_PERCENT)));
}

/** Who a target is for, in words. */
export function subjectText(progress: Pick<KpiProgressDto, "subject" | "subjectRef" | "branch">) {
  const who = progress.subjectRef?.name ?? "The whole business";
  const narrowed =
    progress.branch && KPI_BRANCH_SUBJECTS.includes(progress.subject)
      ? ` at ${progress.branch.name}`
      : "";
  return `${who}${narrowed}`;
}

/** The KPIs a subject may have, in the shared order. */
export function kpisFor(subject: KpiSubject): readonly KpiKey[] {
  return KPI_SUBJECT_KEYS[subject];
}

// The form --------------------------------------------------------------------------------------

export interface KpiForm {
  readonly subject: KpiSubject;
  readonly subjectId: string;
  /** Shown in a picker that searches (staff, supplier) once one is chosen. */
  readonly subjectName: string;
  readonly branchId: string;
  readonly kpi: KpiKey;
  readonly period: KpiPeriod;
  readonly periodOf: string;
  /** Typed target for every kind but money. */
  readonly target: string;
  readonly targetPaisa: Paisa | null;
  readonly alertBelow: string;
  readonly isActive: boolean;
}

export function emptyKpi(today: string): KpiForm {
  return {
    subject: "branch",
    subjectId: "",
    subjectName: "",
    branchId: "",
    kpi: "net_sales",
    period: "month",
    periodOf: today,
    target: "",
    targetPaisa: null,
    alertBelow: formatPercentBp(DEFAULT_ALERT_BP),
    isActive: true,
  };
}

/** Changing the subject keeps the KPI when the new subject has it, else takes its first. */
export function withSubject(form: KpiForm, subject: KpiSubject): KpiForm {
  const keys = kpisFor(subject);
  return {
    ...form,
    subject,
    subjectId: "",
    subjectName: "",
    branchId: KPI_BRANCH_SUBJECTS.includes(subject) ? form.branchId : "",
    kpi: keys.includes(form.kpi) ? form.kpi : (keys[0] ?? "net_sales"),
  };
}

/**
 * A whole number as typed: "120" but not "12.5" or "x".
 * https://regex101.com/?regex=%5E%5Cd%2B%24&testString=120
 */
const WHOLE = /^\d+$/;

/** The target as stored, or null when what is typed is not one. */
export function targetValue(kpi: KpiKey, form: Pick<KpiForm, "target" | "targetPaisa">) {
  const kind = KPI_KEY_KINDS[kpi];
  const text = form.target.trim();
  if (kind === "money") return form.targetPaisa;
  if (kind === "int") return WHOLE.test(text) ? Number(text) : null;
  if (kind === "percent_bp") {
    const bp = readPercentBp(text);
    return Number.isNaN(bp) ? null : bp;
  }
  try {
    return parseQty(text);
  } catch {
    return null;
  }
}

/** A stored target as the form types it. */
export function targetText(kpi: KpiKey, value: number): string {
  const kind = KPI_KEY_KINDS[kpi];
  if (kind === "percent_bp") return formatPercentBp(value);
  if (kind === "qty") return formatQtyGrouped(milliQty(value));
  return String(value);
}

export type KpiProblems = Partial<Record<"subjectId" | "target" | "alertBelow", string>>;

function alertProblem(text: string): string | null {
  const bp = readPercentBp(text);
  if (Number.isNaN(bp) || bp < ALERT_MIN_BP || bp > ALERT_MAX_BP) return "From 10 % to 100 %";
  return null;
}

export function kpiProblems(form: KpiForm): KpiProblems {
  const alert = alertProblem(form.alertBelow);
  return {
    ...(form.subject !== "business" && form.subjectId === ""
      ? { subjectId: "Choose who the target is for" }
      : {}),
    ...(targetValue(form.kpi, form) === null ? { target: "Enter the target" } : {}),
    ...(alert === null ? {} : { alertBelow: alert }),
  };
}

/** The create body; call only without problems. */
export function kpiBody(id: string, form: KpiForm) {
  const branchScoped = KPI_BRANCH_SUBJECTS.includes(form.subject);
  return {
    id,
    subject: form.subject,
    subjectId: form.subject === "business" ? null : form.subjectId,
    branchId: branchScoped && form.branchId !== "" ? form.branchId : null,
    kpi: form.kpi,
    period: form.period,
    periodOf: form.periodOf,
    target: targetValue(form.kpi, form) ?? 0,
    alertBelowBp: readPercentBp(form.alertBelow),
    isActive: form.isActive,
  };
}

/** What a saved target's settings tab edits. */
export interface KpiSettings {
  readonly target: string;
  readonly targetPaisa: Paisa | null;
  readonly alertBelow: string;
  readonly isActive: boolean;
}

export function kpiSettings(progress: KpiProgressDto): KpiSettings {
  const money = KPI_KEY_KINDS[progress.kpi] === "money";
  return {
    target: money ? "" : targetText(progress.kpi, progress.target),
    targetPaisa: money ? paisa(progress.target) : null,
    alertBelow: formatPercentBp(progress.alertBelowBp),
    isActive: progress.isActive,
  };
}

export function settingsProblems(kpi: KpiKey, settings: KpiSettings): KpiProblems {
  const alert = alertProblem(settings.alertBelow);
  return {
    ...(targetValue(kpi, settings) === null ? { target: "Enter the target" } : {}),
    ...(alert === null ? {} : { alertBelow: alert }),
  };
}

/** The PATCH body: only what changed. */
export function settingsChanges(progress: KpiProgressDto, settings: KpiSettings) {
  const target = targetValue(progress.kpi, settings);
  const alertBelowBp = readPercentBp(settings.alertBelow);
  return {
    ...(target === null || target === progress.target ? {} : { target }),
    ...(alertBelowBp === progress.alertBelowBp ? {} : { alertBelowBp }),
    ...(settings.isActive === progress.isActive ? {} : { isActive: settings.isActive }),
  };
}
