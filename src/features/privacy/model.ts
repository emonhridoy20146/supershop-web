/**
 * Privacy (CUS-09…11, CUS-14; task 8.E1, D-243): paths, query keys and the wording the request,
 * breach, register and erasure screens share. Pure, so each screen says it the same way.
 */
import {
  BUSINESS_UTC_OFFSET,
  type BreachIncidentDto,
  type DataRequestDto,
  type DataRequestType,
  type ErasureBlocker,
  type PersonalDataFieldDto,
  type ProcessingActivityDto,
} from "@supershop/shared";
import { formatDate, formatDateTime } from "@/lib/format";

export const PRIVACY_PATH = "/compliance/privacy";
export const REQUESTS_PATH = `${PRIVACY_PATH}/requests`;
export const BREACHES_PATH = `${PRIVACY_PATH}/breaches`;
export const REGISTER_PATH = `${PRIVACY_PATH}/register`;
export const DATA_MAP_PATH = `${PRIVACY_PATH}/data-map`;
export const REPORT_BREACH_PATH = `${BREACHES_PATH}/new`;

export const requestRoute = (id: string): string => `${REQUESTS_PATH}/${id}`;
export const breachRoute = (id: string): string => `${BREACHES_PATH}/${id}`;
export const activityRoute = (id: string): string => `${REGISTER_PATH}/${id}`;

/** The request form, filled in with the customer whose page it was opened from. */
export const newRequestHref = (customerId: string): string =>
  `${REQUESTS_PATH}/new?${new URLSearchParams({ customerId }).toString()}`;

export const privacyKeys = {
  all: ["privacy"] as const,
  requests: (query: object) => ["privacy", "requests", query] as const,
  request: (id: string) => ["privacy", "request", id] as const,
  breaches: (query: object) => ["privacy", "breaches", query] as const,
  breach: (id: string) => ["privacy", "breach", id] as const,
  activities: (query: object) => ["privacy", "activities", query] as const,
  activity: (id: string) => ["privacy", "activity", id] as const,
  dataMap: ["privacy", "data-map"] as const,
  erasure: (customerId: string) => ["privacy", "erasure", customerId] as const,
  own: ["store", "privacy-requests"] as const,
};

const HOUR_MS = 3_600_000;
const HOURS_A_DAY = 24;
const DAY_MS = HOURS_A_DAY * HOUR_MS;
/** The API warns owners this many hours before the authority deadline (D-243). */
const DEADLINE_WARNING_HOURS = 12;

const plural = (count: number, one: string): string =>
  `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;

/** Whether a request is still waiting for an answer. */
export const isOpenRequest = (request: Pick<DataRequestDto, "status">): boolean =>
  request.status === "received" || request.status === "verified";

/** "Due 9 Jan 2027 · 12 days left", "Due today", "3 days late"; the date alone once answered. */
export function requestDueText(
  request: Pick<DataRequestDto, "dueAt" | "status" | "overdue">,
  now: Date = new Date(),
): string {
  const due = `Due ${formatDate(request.dueAt)}`;
  if (!isOpenRequest(request)) return due;
  const left = Math.ceil((new Date(request.dueAt).getTime() - now.getTime()) / DAY_MS);
  if (request.overdue || left < 0) return `${plural(Math.max(1, -left), "day")} late`;
  if (left === 0) return "Due today";
  return `${due} · ${plural(left, "day")} left`;
}

/** What answering a request does, said before the button is pressed. */
export const FULFIL_HELP: Readonly<Record<DataRequestType, string>> = {
  access:
    "Download the copy below and give it to the customer, then write how it was given (printed, by email, on the app).",
  correction: "Correct the details on the customer's page first, then write here what was changed.",
  erasure:
    "Done erases the customer's personal data now: name, phone, addresses and other details are blanked. Their sales stay, without the name. It cannot be undone.",
  objection:
    "Done withdraws marketing and profiling consent on every channel. Order and delivery messages continue.",
};

/** Why a customer cannot be erased now, and what clears it (CUS-10). */
export const ERASURE_BLOCKER_TEXT: Readonly<Record<ErasureBlocker, string>> = {
  legal_hold: "A legal hold is on this customer. It must be released first.",
  credit_balance: "The credit account has a balance. It must be settled first.",
  store_credit: "The wallet holds store credit. It must be used or paid back first.",
  stored_value: "A gift card or prepaid balance holds money. It must be used or paid back first.",
  open_orders: "An online order is still open. It must be delivered or cancelled first.",
  already_erased: "This customer was erased already.",
};

/** What erasing a customer does to a column of the data map. */
export const ON_ERASE_LABELS: Readonly<Record<PersonalDataFieldDto["onErase"], string>> = {
  blank: "Emptied",
  null: "Removed",
  replace: "Replaced with a placeholder",
  keep: "Kept",
};

export type BreachStepKey = "assess" | "authority" | "subjects" | "contain" | "close";

export interface BreachStep {
  readonly key: BreachStepKey;
  readonly label: string;
  readonly done: boolean;
  /** False when the assessed risk does not need this notice. */
  readonly needed: boolean;
}

/** The breach checklist in order: what is done, what the risk needs, and what does not apply. */
export function breachSteps(breach: BreachIncidentDto): BreachStep[] {
  const assessed = breach.risk !== null;
  const contained = breach.status === "contained" || breach.status === "closed";
  return [
    { key: "assess", label: "Assess the risk", done: assessed, needed: true },
    {
      key: "authority",
      label: "Tell the data protection authority",
      done: breach.authorityNotifiedAt !== null,
      needed: !assessed || breach.authorityNoticeRequired,
    },
    {
      key: "subjects",
      label: "Tell the people affected",
      done: breach.subjectsNotifiedAt !== null,
      needed: !assessed || breach.subjectsNoticeRequired,
    },
    { key: "contain", label: "Contain it", done: contained, needed: true },
    {
      key: "close",
      label: "Close with the lessons learnt",
      done: breach.closedAt !== null,
      needed: true,
    },
  ];
}

/** Why the breach cannot close yet; null when it can (the API checks the same). */
export function closeBlock(breach: BreachIncidentDto): string | null {
  if (breach.status === "closed") return "The breach is closed.";
  if (breach.risk === null) return "Assess the risk first.";
  if (breach.status !== "contained") return "Record the breach as contained first.";
  if (breach.authorityNoticeRequired && !breach.authorityNotifiedAt)
    return "This risk needs the authority told first.";
  if (breach.subjectsNoticeRequired && !breach.subjectsNotifiedAt)
    return "This risk needs the people affected told first.";
  return null;
}

export type DeadlineTone = "destructive" | "warning" | "neutral" | "success";

/** The authority deadline in words, with how urgent it is. */
export function deadlineText(
  breach: Pick<
    BreachIncidentDto,
    "risk" | "authorityNoticeRequired" | "authorityNotifiedAt" | "authorityDueAt" | "status"
  >,
  now: Date = new Date(),
): { text: string; tone: DeadlineTone } {
  if (breach.authorityNotifiedAt)
    return {
      text: `Authority told ${formatDateTime(breach.authorityNotifiedAt)}`,
      tone: "success",
    };
  if (breach.risk !== null && !breach.authorityNoticeRequired)
    return { text: "Low risk: the authority need not be told", tone: "neutral" };
  const by = formatDateTime(breach.authorityDueAt);
  if (breach.status === "closed") return { text: `Authority deadline was ${by}`, tone: "neutral" };
  const hours = Math.floor((new Date(breach.authorityDueAt).getTime() - now.getTime()) / HOUR_MS);
  const prefix = breach.risk === null ? "If the risk needs it, tell" : "Tell";
  if (hours < 0)
    return {
      text: `${plural(-hours, "hour")} late: ${prefix.toLowerCase()} the authority now`,
      tone: "destructive",
    };
  return {
    text: `${prefix} the authority by ${by} · ${plural(hours, "hour")} left`,
    tone: hours < DEADLINE_WARNING_HOURS ? "warning" : "neutral",
  };
}

/** "Kept until 9 Dec 2031" for a retired activity (CUS-14: at least five years). */
export function keepUntilText(activity: Pick<ProcessingActivityDto, "keepUntil">): string | null {
  return activity.keepUntil ? `Kept in the register until ${formatDate(activity.keepUntil)}` : null;
}

/** One recipient per line, blanks and repeats dropped. */
export function linesOf(text: string): string[] {
  return [...new Set(text.split("\n").map((line) => line.trim()))].filter(Boolean);
}

/** Dhaka is six hours ahead of UTC all year (shared `dates.ts`). */
const DHAKA_UTC_HOURS = 6;
const DHAKA_OFFSET_MS = DHAKA_UTC_HOURS * HOUR_MS;
/** "2026-12-09T12:00": the length of a datetime-local value. */
const LOCAL_INPUT_LENGTH = 16;

/** A moment as a datetime-local value in Dhaka time, the time staff read on the clock. */
export function dhakaInputValue(at: Date): string {
  return new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, LOCAL_INPUT_LENGTH);
}

/** A datetime-local value typed in Dhaka time as an ISO instant; null when empty. */
export function instantOfDhakaInput(value: string): string | null {
  if (!value) return null;
  const at = new Date(`${value}:00${BUSINESS_UTC_OFFSET}`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}
