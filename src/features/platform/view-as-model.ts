import { IMPERSONATION_END_REASON_LABELS, type ImpersonationDto } from "@supershop/shared";

/** OPS-08 (D-184): view as a user, read-only, for support. */

export const MIN_MINUTES = 5;
export const MAX_MINUTES = 60;
export const DEFAULT_MINUTES = 30;
const MIN_REASON = 10;
const MS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;
const TWO_DIGITS = 2;

export interface ViewAsForm {
  readonly reason: string;
  readonly minutes: string;
}

export const emptyViewAs: ViewAsForm = { reason: "", minutes: String(DEFAULT_MINUTES) };

export function viewAsProblems(form: ViewAsForm): Record<string, string> {
  const problems: Record<string, string> = {};
  if (form.reason.trim().length < MIN_REASON)
    problems.reason = `Say why in at least ${MIN_REASON} characters (the user is told)`;
  const minutes = Number(form.minutes);
  if (!Number.isInteger(minutes) || minutes < MIN_MINUTES || minutes > MAX_MINUTES)
    problems.minutes = `Between ${MIN_MINUTES} and ${MAX_MINUTES} minutes`;
  return problems;
}

export const viewAsBody = (userId: string, form: ViewAsForm) => ({
  userId,
  reason: form.reason.trim(),
  minutes: Number(form.minutes),
});

/** Whole seconds left, never below zero. */
export const secondsLeft = (endsAt: string, nowMs: number) =>
  Math.max(0, Math.floor((Date.parse(endsAt) - nowMs) / MS_PER_SECOND));

/** "12:05" */
export function clockText(seconds: number): string {
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  return `${minutes}:${String(seconds % SECONDS_PER_MINUTE).padStart(TWO_DIGITS, "0")}`;
}

/** A session's outcome: "Live", "Stopped", "Time ran out". */
export const sessionStateText = (session: Pick<ImpersonationDto, "active" | "endReason">) =>
  session.active || !session.endReason
    ? "Live"
    : IMPERSONATION_END_REASON_LABELS[session.endReason];
