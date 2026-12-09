import {
  DATA_CLASS_LABELS,
  DATA_CLASSES,
  type DataClass,
  type PartitionArchiveDto,
  type RetentionAction,
  type RetentionOverviewDto,
  type RetentionPolicyDto,
  type SystemHealthDto,
} from "@supershop/shared";

type Tone = "success" | "warning" | "destructive" | "neutral";

/** OPS-09: what the nightly job does to a record once its period is over. */
export const RETENTION_ACTION_TEXT: Readonly<Record<RetentionAction, string>> = {
  keep: "Never removed by the system",
  delete: "Deleted",
  redact: "Personal details blanked; the record stays",
};

type RunStatus = NonNullable<RetentionOverviewDto["lastRun"]>["status"];

export const RETENTION_RUN_TEXT: Readonly<Record<RunStatus, { label: string; tone: Tone }>> = {
  running: { label: "Running", tone: "neutral" },
  succeeded: { label: "Succeeded", tone: "success" },
  failed: { label: "Failed", tone: "destructive" },
};

const SINGULAR_UNIT: Readonly<Record<RetentionPolicyDto["keep"]["unit"], string>> = {
  days: "day",
  months: "month",
  years: "year",
};

/** "90 days", "1 month", "12 years"; fixed periods say they are set by law. */
export function keepText(policy: Pick<RetentionPolicyDto, "keep" | "settingField">): string {
  const { amount, unit } = policy.keep;
  const period = `${amount.toLocaleString("en-US")} ${amount === 1 ? SINGULAR_UNIT[unit] : unit}`;
  return policy.settingField === null ? `${period} (by law)` : period;
}

export interface PolicyGroup {
  readonly dataClass: DataClass;
  readonly label: string;
  readonly policies: readonly RetentionPolicyDto[];
}

/** Policies under their data class, in the shared class order; empty classes are left out. */
export function groupPolicies(policies: readonly RetentionPolicyDto[]): PolicyGroup[] {
  return DATA_CLASSES.map((dataClass) => ({
    dataClass,
    label: DATA_CLASS_LABELS[dataClass],
    policies: policies.filter((policy) => policy.dataClass === dataClass),
  })).filter((group) => group.policies.length > 0);
}

/** Rows the last run removed or blanked for a policy; null when it did not report one. */
export function lastRunCount(lastRun: RetentionOverviewDto["lastRun"], key: string): number | null {
  return lastRun?.counts[key] ?? null;
}

/** "31 deleted in the last clean-up" / "8 blanked …"; null when the run reported nothing. */
export function lastRunNote(action: RetentionAction, removed: number | null): string | null {
  if (removed === null || action === "keep") return null;
  return `${removed.toLocaleString("en-US")} ${action === "redact" ? "blanked" : "deleted"} in the last clean-up`;
}

function count(amount: number, word: string): string {
  return `${amount.toLocaleString("en-US")} ${word}${amount === 1 ? "" : "s"}`;
}

/** OPS-06: where the old months of the large tables are (a partition is one table's month). */
export function archiveText(archive: PartitionArchiveDto): string {
  if (archive.tablespace === null) {
    return "No archive storage is set up: every month stays on the main storage.";
  }
  const waiting =
    archive.waiting > 0 ? ` ${count(archive.waiting, "partition")} move on the next run.` : "";
  const held =
    archive.held > 0
      ? ` ${count(archive.held, "partition")} due to move ${archive.held === 1 ? "stays" : "stay"} because a legal hold covers ${archive.held === 1 ? "its month" : "their months"}.`
      : "";
  return `A month moves to “${archive.tablespace}” ${count(archive.afterMonths, "month")} after it ends; ${count(archive.archived, "partition")} there now.${waiting}${held}`;
}

/** VAT-21 (D-241): what active legal holds do to the clean-up. */
export function legalHoldsText(active: number): string {
  if (active === 0) return "No legal hold is active: every period below applies.";
  return `${count(active, "legal hold")} ${active === 1 ? "is" : "are"} active: the records ${active === 1 ? "it covers" : "they cover"} are kept whatever the periods below say.`;
}

type Replica = SystemHealthDto["database"]["replica"];

/** OPS-06: whether reports read the replica, in words, with a badge tone. */
export function replicaText(replica: Replica): { label: string; tone: Tone } {
  if (!replica.configured)
    return { label: "Not set up; reports read the main database", tone: "neutral" };
  if (replica.lagSeconds === null) {
    return { label: "Not answering; reports read the main database", tone: "warning" };
  }
  const lag = `${Math.round(replica.lagSeconds).toLocaleString("en-US")} s behind`;
  return replica.usedForReports
    ? { label: `Reports read it · ${lag}`, tone: "success" }
    : { label: `${lag}; reports read the main database`, tone: "warning" };
}
