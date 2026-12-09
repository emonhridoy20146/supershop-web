import {
  ASSISTANT_MAX_QUESTIONS_PER_CONVERSATION,
  type AnalyticsQuery,
  type AssistantConversationDto,
  type AssistantSourceDto,
  type AssistantStatusDto,
  type SopDocumentDto,
  type SopStatus,
} from "@supershop/shared";
import { workspaceFromSaved, workspaceParams } from "@/features/analytics/workspace-model";

/** AIA-01, AIA-02 (D-226): the staff AI assistant and the SOP documents it answers from. */

export const ASSISTANT = "/assistant";
export const CONVERSATIONS = `${ASSISTANT}/conversations`;
export const SOPS = `${ASSISTANT}/sops`;

export const conversationHref = (id: string) => `${CONVERSATIONS}/${id}`;
export const sopHref = (id: string) => `${SOPS}/${id}`;

export const SOP_STATUS_TONES: Readonly<Record<SopStatus, "neutral" | "success" | "warning">> = {
  draft: "neutral",
  published: "success",
  archived: "warning",
};

// Answer text -------------------------------------------------------------------------------------

export type AnswerPart =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "cite"; readonly key: string };

const CITE_OPEN = "[S";
const CITE_CLOSE = "]";

const isDigits = (value: string) =>
  value.length > 0 && [...value].every((char) => char >= "0" && char <= "9");

/** One piece after a "[S": a citation and the text after it, or plain text. */
function partsAfterOpen(piece: string): AnswerPart[] {
  const close = piece.indexOf(CITE_CLOSE);
  const digits = close < 0 ? "" : piece.slice(0, close);
  if (!isDigits(digits)) return [{ kind: "text", text: `${CITE_OPEN}${piece}` }];
  const rest = piece.slice(close + CITE_CLOSE.length);
  return [
    { kind: "cite", key: `S${digits}` },
    { kind: "text", text: rest },
  ];
}

function mergeText(parts: readonly AnswerPart[], part: AnswerPart): AnswerPart[] {
  if (part.kind === "text" && part.text.length === 0) return [...parts];
  const last = parts.at(-1);
  if (part.kind === "text" && last?.kind === "text")
    return [...parts.slice(0, -1), { kind: "text", text: last.text + part.text }];
  return [...parts, part];
}

/**
 * The answer as text and citation markers: "Count the till [S1][S2]." gives the text, S1, S2
 * and ".". A bracket that is not `[S<digits>]` stays text. Adjacent text pieces are merged.
 */
export function answerParts(text: string): AnswerPart[] {
  const [first = "", ...pieces] = text.split(CITE_OPEN);
  return [{ kind: "text", text: first } as const, ...pieces.flatMap(partsAfterOpen)].reduce<
    AnswerPart[]
  >(mergeText, []);
}

/** The number a citation marker shows: S3 → 3. */
export const citeNumber = (key: string) => key.slice(1);

/** The id of a source's entry in the list under the answer, for the marker's link. */
export const sourceAnchor = (messageId: string, key: string) => `source-${messageId}-${key}`;
export const queryAnchor = (messageId: string, key: string) => `query-${messageId}-${key}`;

/** Cited sources first, in citation order; then the rest the assistant looked at. */
export function orderedSources(
  sources: readonly AssistantSourceDto[],
  text: string,
): AssistantSourceDto[] {
  const order = answerParts(text)
    .filter((part) => part.kind === "cite")
    .map((part) => part.key);
  const rank = (source: AssistantSourceDto) => {
    const at = order.indexOf(source.key);
    return at < 0 ? order.length : at;
  };
  return [...sources].sort((a, b) => rank(a) - rank(b));
}

export const SOURCE_TYPE_LABELS: Readonly<Record<AssistantSourceDto["type"], string>> = {
  sop: "SOP",
  product: "Product",
  task: "Task",
  report: "Report",
};

export function sourceText(source: AssistantSourceDto): string {
  const version = source.version === null ? "" : ` (version ${String(source.version)})`;
  return `${source.label}${version}`;
}

// Report questions --------------------------------------------------------------------------------

/** The analytics workspace's address query with the assistant's report question filled in. */
export function workspaceSearch(query: AnalyticsQuery): string {
  const workspace = workspaceFromSaved(query, { from: query.from, to: query.to });
  const params = Object.entries(workspaceParams(workspace)).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return new URLSearchParams(params).toString();
}

/** `$1 = Main` … for the SQL's parameters. */
export const paramLines = (params: readonly string[]) =>
  params.map((value, index) => `$${String(index + 1)} = ${value}`);

// Asking ------------------------------------------------------------------------------------------

export const QUESTION_MAX = 2000;

export type AskBlock =
  | { readonly kind: "ok" }
  | { readonly kind: "unavailable"; readonly reason: string }
  | { readonly kind: "daily_limit"; readonly limit: number }
  | { readonly kind: "full" };

/** Why the ask box is closed, if it is: switched off, the day's questions used, or a full thread. */
export function askBlock(
  status: AssistantStatusDto,
  conversation: Pick<AssistantConversationDto, "questions"> | null,
): AskBlock {
  if (!status.available)
    return { kind: "unavailable", reason: status.reason ?? "The assistant is off." };
  if (status.questionsToday >= status.dailyLimit)
    return { kind: "daily_limit", limit: status.dailyLimit };
  if (conversation && conversation.questions >= ASSISTANT_MAX_QUESTIONS_PER_CONVERSATION)
    return { kind: "full" };
  return { kind: "ok" };
}

export function questionsLeftText(status: AssistantStatusDto): string {
  const left = Math.max(0, status.dailyLimit - status.questionsToday);
  return `${String(left)} of ${String(status.dailyLimit)} questions left today`;
}

export function questionsInThreadText(questions: number): string {
  return `${String(questions)} of ${String(ASSISTANT_MAX_QUESTIONS_PER_CONVERSATION)} questions`;
}

export function questionProblem(question: string): string | null {
  const trimmed = question.trim();
  if (trimmed.length === 0) return "Write a question";
  if (trimmed.length > QUESTION_MAX)
    return `Keep the question under ${String(QUESTION_MAX)} characters`;
  return null;
}

// SOP documents -----------------------------------------------------------------------------------

export interface SopForm {
  readonly title: string;
  readonly category: string;
  readonly body: string;
  readonly branchId: string;
  readonly roleIds: readonly string[];
}

export const emptySop = (): SopForm => ({
  title: "",
  category: "",
  body: "",
  branchId: "",
  roleIds: [],
});

export const formOfSop = (sop: SopDocumentDto): SopForm => ({
  title: sop.title,
  category: sop.category ?? "",
  body: sop.body,
  branchId: sop.branch?.id ?? "",
  roleIds: sop.roles.map((role) => role.id),
});

export type SopProblems = Partial<Record<"title" | "category" | "body", string>>;

const TITLE_MIN = 3;
const TITLE_MAX = 200;
const CATEGORY_MAX = 60;
export const SOP_BODY_LIMIT = 100_000;

export function sopProblems(form: SopForm): SopProblems {
  const problems: { -readonly [K in keyof SopProblems]: string } = {};
  const title = form.title.trim();
  if (title.length < TITLE_MIN) problems.title = `Write at least ${String(TITLE_MIN)} characters`;
  else if (title.length > TITLE_MAX)
    problems.title = `Keep it under ${String(TITLE_MAX)} characters`;
  if (form.category.trim().length > CATEGORY_MAX)
    problems.category = `Keep it under ${String(CATEGORY_MAX)} characters`;
  if (form.body.trim().length === 0) problems.body = "Write the procedure";
  else if (form.body.length > SOP_BODY_LIMIT)
    problems.body = `Keep it under ${SOP_BODY_LIMIT.toLocaleString("en-US")} characters`;
  return problems;
}

/** The create body: blanks become null (every branch, no category); no roles = every role. */
export function sopBody(form: SopForm) {
  return {
    title: form.title.trim(),
    category: form.category.trim() || null,
    body: form.body,
    branchId: form.branchId || null,
    roleIds: [...form.roleIds],
  };
}

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** Only what changed, with the version the editor started from; null when nothing changed. */
export function sopPatch(form: SopForm, sop: SopDocumentDto) {
  const next = sopBody(form);
  const changes = {
    ...(next.title === sop.title ? {} : { title: next.title }),
    ...(next.category === sop.category ? {} : { category: next.category }),
    ...(next.body === sop.body ? {} : { body: next.body }),
    ...(next.branchId === (sop.branch?.id ?? null) ? {} : { branchId: next.branchId }),
    ...(sameIds(
      next.roleIds,
      sop.roles.map((role) => role.id),
    )
      ? {}
      : { roleIds: next.roleIds }),
  };
  if (Object.keys(changes).length === 0) return null;
  return { ...changes, ifUnmodifiedSince: sop.updatedAt };
}

export const sopBranchText = (sop: Pick<SopDocumentDto, "branch">) =>
  sop.branch?.name ?? "Every branch";

export const sopRolesText = (sop: Pick<SopDocumentDto, "roles">) =>
  sop.roles.length === 0 ? "Every staff role" : sop.roles.map((role) => role.name).join(", ");

/** Who reads a published document, e.g. "Cashier and Manager staff at Main". */
export function sopAudienceText(sop: Pick<SopDocumentDto, "branch" | "roles">): string {
  const who =
    sop.roles.length === 0
      ? "Every staff member"
      : `${sop.roles.map((role) => role.name).join(", ")} staff`;
  return `${who} ${sop.branch ? `at ${sop.branch.name}` : "at every branch"}`;
}

export const canEditSop = (sop: Pick<SopDocumentDto, "status">) => sop.status !== "archived";
export const canPublishSop = (sop: Pick<SopDocumentDto, "status">) => sop.status === "draft";
export const canArchiveSop = (sop: Pick<SopDocumentDto, "status">) => sop.status !== "archived";
