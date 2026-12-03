import type {
  ComplianceTaskStatus,
  ExpiryState,
  FilingStatus,
  InspectionOutcome,
  LicenceDto,
} from "@supershop/shared";

type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const EXPIRY_STATE: Readonly<Record<ExpiryState, { label: string; tone: Tone }>> = {
  valid: { label: "Valid", tone: "success" },
  expiring: { label: "Renew soon", tone: "warning" },
  expired: { label: "Expired", tone: "destructive" },
  no_expiry: { label: "No expiry", tone: "neutral" },
};

export const TASK_STATUS: Readonly<Record<ComplianceTaskStatus, { label: string; tone: Tone }>> = {
  open: { label: "Open", tone: "info" },
  done: { label: "Done", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const OUTCOME: Readonly<Record<InspectionOutcome, { label: string; tone: Tone }>> = {
  no_issue: { label: "No issue", tone: "success" },
  warning: { label: "Warning", tone: "warning" },
  fine: { label: "Fined", tone: "destructive" },
  sealed: { label: "Sealed", tone: "destructive" },
  other: { label: "Other", tone: "neutral" },
};

export const FILING_STATUS: Readonly<Record<FilingStatus, { label: string; tone: Tone }>> = {
  done: { label: "Done", tone: "success" },
  upcoming: { label: "Upcoming", tone: "neutral" },
  due: { label: "Due this week", tone: "warning" },
  overdue: { label: "Overdue", tone: "destructive" },
};

/** "Expires 3 Jan 2027 (in 32 days)", "Expired 28 days ago" or "No expiry date". */
export function expiryText(
  expiresOn: string | null,
  daysToExpiry: number | null,
  formatDate: (date: string) => string,
): string {
  if (expiresOn === null || daysToExpiry === null) return "No expiry date";
  const date = formatDate(expiresOn);
  if (daysToExpiry < 0)
    return `Expired ${date} (${-daysToExpiry} day${daysToExpiry === -1 ? "" : "s"} ago)`;
  if (daysToExpiry === 0) return `Expires today, ${date}`;
  return `Expires ${date} (in ${daysToExpiry} day${daysToExpiry === 1 ? "" : "s"})`;
}

/** Where a licence applies: the company or a site. */
export function licenceScope(licence: Pick<LicenceDto, "legalEntity" | "branch">): string {
  if (licence.branch) return `${licence.branch.code} · ${licence.branch.name}`;
  return licence.legalEntity ? `${licence.legalEntity.name} (company)` : "Company";
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** "March 2027" for `2027-03`; "Q2 2026–27 (Oct–Dec)" for `2026-Q2`. */
export function periodLabel(period: string): string {
  const quarter = /^(\d{4})-Q([1-4])$/.exec(period);
  if (quarter) {
    const start = Number(quarter[1]);
    const n = Number(quarter[2]);
    const span = ["Jul–Sep", "Oct–Dec", "Jan–Mar", "Apr–Jun"][n - 1] ?? "";
    return `Q${n} ${start}–${String((start + 1) % 100).padStart(2, "0")} (${span})`;
  }
  const month = /^(\d{4})-(\d{2})$/.exec(period);
  if (month) return `${MONTHS[Number(month[2]) - 1] ?? ""} ${month[1]}`;
  return period;
}

/** The calendar's default window: the month before this one to three months ahead. */
export function calendarWindow(today: string): { from: string; to: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const from = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  const to = new Date(Date.UTC(year, month + 3, 0)).toISOString().slice(0, 10);
  return { from, to };
}
