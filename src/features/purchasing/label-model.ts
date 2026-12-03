import {
  businessDateOf,
  LABEL_ISSUE_LABELS,
  paisa,
  type GoodsReceiptLineDto,
  type LabelCheckBody,
  type LabelCheckDto,
  type LabelIssue,
  type Paisa,
} from "@supershop/shared";

/** What the receiver types for one line's label (PUR-12). */
export interface LabelForm {
  readonly mrpPaisa: Paisa | null;
  readonly mfgDate: string;
  readonly expiryDate: string;
  readonly bstiNo: string;
  readonly bfsaNo: string;
  readonly note: string;
}

/** The form for a line: its last check, else what the receipt line already says. */
export function labelFormOf(
  line: GoodsReceiptLineDto,
  check: LabelCheckDto | undefined,
): LabelForm {
  if (check)
    return {
      mrpPaisa: check.mrpPaisa === null ? null : paisa(check.mrpPaisa),
      mfgDate: check.mfgDate ?? "",
      expiryDate: check.expiryDate ?? "",
      bstiNo: check.bstiNo ?? "",
      bfsaNo: check.bfsaNo ?? "",
      note: check.note ?? "",
    };
  return {
    mrpPaisa: line.mrpPaisa === null ? null : paisa(line.mrpPaisa),
    mfgDate: line.manufactureDate ?? "",
    expiryDate: line.expiryDate ?? "",
    bstiNo: "",
    bfsaNo: "",
    note: "",
  };
}

/** The request body: empty fields are "not printed on the label". */
export function labelBody(form: LabelForm): LabelCheckBody {
  const text = (value: string) => (value.trim() === "" ? null : value.trim());
  return {
    mrpPaisa: form.mrpPaisa,
    mfgDate: text(form.mfgDate),
    expiryDate: text(form.expiryDate),
    bstiNo: text(form.bstiNo),
    bfsaNo: text(form.bfsaNo),
    note: text(form.note),
  };
}

export type LabelState = "unchecked" | "compliant" | "issues";

export function labelStateOf(check: LabelCheckDto | undefined): LabelState {
  if (!check) return "unchecked";
  return check.compliant ? "compliant" : "issues";
}

/** How many lines are checked and how many have problems. */
export function labelSummary(
  lines: readonly Pick<GoodsReceiptLineDto, "id">[],
  checks: readonly LabelCheckDto[],
): { checked: number; withIssues: number; total: number } {
  const byItem = new Map(checks.map((check) => [check.goodsReceiptItemId, check]));
  let checked = 0;
  let withIssues = 0;
  for (const line of lines) {
    const check = byItem.get(line.id);
    if (!check) continue;
    checked += 1;
    if (!check.compliant) withIssues += 1;
  }
  return { checked, withIssues, total: lines.length };
}

export function issueText(issue: LabelIssue): string {
  return LABEL_ISSUE_LABELS[issue];
}

/** The posting refusal's details (rule LABEL_CHECK), when they are in the expected shape. */
export function labelRefusalOf(details: unknown): {
  readonly uncheckedLines: readonly number[];
  readonly nonCompliantLines: readonly { lineNo: number; issues: readonly LabelIssue[] }[];
} | null {
  if (typeof details !== "object" || details === null) return null;
  const unchecked =
    "uncheckedLines" in details && Array.isArray(details.uncheckedLines)
      ? details.uncheckedLines.filter((value): value is number => typeof value === "number")
      : [];
  const failing =
    "nonCompliantLines" in details && Array.isArray(details.nonCompliantLines)
      ? details.nonCompliantLines.flatMap((entry: unknown) =>
          typeof entry === "object" &&
          entry !== null &&
          "lineNo" in entry &&
          typeof entry.lineNo === "number" &&
          "issues" in entry &&
          Array.isArray(entry.issues)
            ? [
                {
                  lineNo: entry.lineNo,
                  issues: entry.issues.filter(
                    (issue: unknown): issue is LabelIssue =>
                      typeof issue === "string" && issue in LABEL_ISSUE_LABELS,
                  ),
                },
              ]
            : [],
        )
      : [];
  if (unchecked.length === 0 && failing.length === 0) return null;
  return { uncheckedLines: unchecked, nonCompliantLines: failing };
}

/** Today's business date (Dhaka), outside components so render stays pure. */
export function businessToday(): string {
  return businessDateOf(new Date());
}
