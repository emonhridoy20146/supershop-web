/**
 * Pure helpers of the feedback screens (task 7.6, MKT-10, D-168): the answer form checked like the
 * API, NPS bands and shares, and the opt-out choice.
 */
import {
  feedbackAnswerBodySchema,
  npsBand,
  recordFeedbackBodySchema,
  type FeedbackSummaryDto,
} from "@supershop/shared";
import type { Tone } from "./model";

export type NpsBand = ReturnType<typeof npsBand>;

/** 0 to 10, the "would you recommend us" scale. */
export const NPS_SCORES = Array.from({ length: 11 }, (_, score) => score);
/** 1 to 5 stars. */
export const STAR_RATINGS = [1, 2, 3, 4, 5] as const;

export const NPS_BAND_LABELS: Readonly<Record<NpsBand, string>> = {
  promoter: "Promoters (9–10)",
  passive: "Passives (7–8)",
  detractor: "Detractors (0–6)",
};

export const NPS_BAND_TONES: Readonly<Record<NpsBand, Tone>> = {
  promoter: "success",
  passive: "warning",
  detractor: "destructive",
};

export const STAR_LABELS: Readonly<Record<(typeof STAR_RATINGS)[number], string>> = {
  1: "1 star — very poor",
  2: "2 stars — poor",
  3: "3 stars — fair",
  4: "4 stars — good",
  5: "5 stars — excellent",
};

/** "+42", "−8", "0" or "—" without answers. */
export function npsText(nps: number | null): string {
  if (nps === null) return "—";
  if (nps > 0) return `+${nps}`;
  if (nps < 0) return `−${Math.abs(nps)}`;
  return "0";
}

const PERCENT = 100;

/** Whole-percent share, rounded half up; 0 of 0 is 0. */
export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.floor((part * PERCENT * 2 + whole) / (2 * whole));
}

/** "12 of 40 answered (30%)". */
export function responseRateText(
  summary: Pick<FeedbackSummaryDto, "requestsSent" | "requestsAnswered">,
) {
  if (summary.requestsSent === 0) return "No feedback links sent in this period";
  return `${summary.requestsAnswered.toLocaleString("en-US")} of ${summary.requestsSent.toLocaleString("en-US")} answered (${percentOf(summary.requestsAnswered, summary.requestsSent)}%)`;
}

/** Each band's share of the NPS answers, in display order. */
export function bandShares(
  summary: Pick<FeedbackSummaryDto, "promoters" | "passives" | "detractors" | "npsResponses">,
) {
  const counts: Record<NpsBand, number> = {
    promoter: summary.promoters,
    passive: summary.passives,
    detractor: summary.detractors,
  };
  return (["promoter", "passive", "detractor"] as const).map((band) => ({
    band,
    count: counts[band],
    percent: percentOf(counts[band], summary.npsResponses),
  }));
}

/** Five stars first. */
export function ratingRows(ratings: FeedbackSummaryDto["ratings"]) {
  const total = ratings.reduce((sum, count) => sum + count, 0);
  return [...STAR_RATINGS].reverse().map((stars) => {
    const count = ratings[stars - 1] ?? 0;
    return { stars, count, percent: percentOf(count, total) };
  });
}

/** The average of the star ratings to one decimal, or null without any. */
export function averageRating(ratings: FeedbackSummaryDto["ratings"]): string | null {
  const total = ratings.reduce((sum, count) => sum + count, 0);
  if (total === 0) return null;
  const points = ratings.reduce((sum, count, index) => sum + count * (index + 1), 0);
  const tenths = Math.floor((points * 20 + total) / (2 * total));
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

// Answer form ---------------------------------------------------------------------------------------

export interface AnswerForm {
  readonly nps: number | null;
  readonly rating: number | null;
  readonly comment: string;
}

export const emptyAnswerForm = (): AnswerForm => ({ nps: null, rating: null, comment: "" });

export const answerBody = (form: AnswerForm) => ({
  nps: form.nps,
  rating: form.rating,
  comment: form.comment.trim() || null,
});

/** The public form's single check: something must be given. */
export function answerProblem(form: AnswerForm): string | null {
  const parsed = feedbackAnswerBodySchema.safeParse(answerBody(form));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the answer");
}

export interface RecordForm extends AnswerForm {
  readonly customerId: string | null;
}

export const emptyRecordForm = (): RecordForm => ({ ...emptyAnswerForm(), customerId: null });

export function recordBody(form: RecordForm, id: string, branchId: string) {
  return {
    id,
    branchId,
    customerId: form.customerId,
    saleId: null,
    source: "staff" as const,
    ...answerBody(form),
  };
}

export function recordProblem(form: RecordForm, id: string, branchId: string): string | null {
  const parsed = recordFeedbackBodySchema.safeParse(recordBody(form, id, branchId));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the answer");
}
