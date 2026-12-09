import { feedbackAnswerBodySchema, recordFeedbackBodySchema } from "@supershop/shared";
import { answerBody, recordBody, type AnswerForm, type RecordForm } from "./feedback-model";

/*
 * MKT-10: the feedback forms checked like the API, apart from the model so the screens that
 * only show feedback do not load the schemas (05 §11).
 */

/** The public form's single check: something must be given. */
export function answerProblem(form: AnswerForm): string | null {
  const parsed = feedbackAnswerBodySchema.safeParse(answerBody(form));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the answer");
}

export function recordProblem(form: RecordForm, id: string, branchId: string): string | null {
  const parsed = recordFeedbackBodySchema.safeParse(recordBody(form, id, branchId));
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the answer");
}
