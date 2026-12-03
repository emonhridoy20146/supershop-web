import {
  depreciationThrough,
  paisa,
  parsePercentBp,
  type CreateFixedAssetBody,
  type CreateLoanBody,
  type DepreciationBook,
  type DepreciationMethod,
  type FixedAssetStatus,
  type LoanRepaymentMethod,
  type LoanType,
  type Paisa,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";

/** FIN-02 */
export const DEPRECIATION_METHOD_LABELS: Readonly<Record<DepreciationMethod, string>> = {
  straight_line: "Straight line",
  reducing_balance: "Reducing balance",
};

export const DEPRECIATION_BOOK_LABELS: Readonly<Record<DepreciationBook, string>> = {
  accounting: "Accounts",
  tax: "Tax (Income Tax rates)",
};

export const ASSET_STATUS: Readonly<Record<FixedAssetStatus, { status: Status; label: string }>> = {
  active: { status: "active", label: "In use" },
  disposed: { status: "completed", label: "Sold" },
  written_off: { status: "voided", label: "Written off" },
};

/** FIN-09 */
export const LOAN_TYPE_LABELS: Readonly<Record<LoanType, string>> = {
  bank_loan: "Bank loan",
  owner_loan: "Owner's loan",
  lease: "Lease",
};

/** "2026-11" → "November 2026". */
export function monthLabel(period: string): string {
  const [year, month] = period.split("-").map(Number) as [number, number];
  const name = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-GB", {
    month: "long",
    timeZone: "UTC",
  });
  return `${name} ${year}`;
}

/** The month of a business date, and the month before it (`YYYY-MM`). */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function previousMonth(period: string): string {
  const [year, month] = period.split("-").map(Number) as [number, number];
  const index = year * 12 + (month - 1) - 1;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "3 years 6 months" from a life in months. */
export function lifeText(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    years > 0 ? `${years} year${years === 1 ? "" : "s"}` : "",
    rest > 0 ? `${rest} month${rest === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return parts.join(" ") || "0 months";
}

function rateOf(text: string): number | null {
  if (text.trim() === "") return null;
  try {
    const bp = parsePercentBp(text);
    return bp > 0 && bp <= 10_000 ? bp : null;
  } catch {
    return null;
  }
}

function wholeOf(text: string, min: number, max: number): number | null {
  const value = Number(text.trim());
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : null;
}

export interface AssetDraft {
  readonly code: string;
  readonly name: string;
  readonly category: string;
  readonly branchId: string;
  readonly acquiredOn: string;
  readonly cost: Paisa | null;
  readonly salvage: Paisa | null;
  readonly method: DepreciationMethod;
  readonly lifeMonths: string;
  readonly rate: string;
  readonly taxBook: boolean;
  readonly taxMethod: DepreciationMethod;
  readonly taxRate: string;
  readonly taxCap: Paisa | null;
  readonly assetAccountId: string;
  readonly serialNo: string;
  readonly note: string;
  readonly funding: "supplier" | "cash" | "capital";
  readonly supplierId: string;
  readonly cashAccountId: string;
}

type Problem = { readonly field: string; readonly message: string };

/** The asset as the API takes it (without its id), or the first problem and its field. */
export function assetBody(
  draft: AssetDraft,
): { body: Omit<CreateFixedAssetBody, "id"> } | { problem: Problem } {
  const fail = (field: string, message: string) => ({ problem: { field, message } });
  if (draft.code.trim() === "") return fail("code", "Give the asset a code");
  if (!/^[A-Za-z0-9][A-Za-z0-9-/]*$/.test(draft.code.trim()))
    return fail("code", "Letters, digits, - and / only");
  if (draft.name.trim() === "") return fail("name", "Name the asset");
  if (draft.category.trim() === "") return fail("category", "Give a category, e.g. Furniture");
  if (!draft.branchId) return fail("branchId", "Choose the branch that uses it");
  if (!draft.acquiredOn) return fail("acquiredOn", "Enter when it was bought");
  if (draft.cost === null || draft.cost <= 0) return fail("cost", "Enter what it cost");
  const salvage = draft.salvage ?? paisa(0);
  if (salvage >= draft.cost) return fail("salvage", "Salvage must be less than the cost");
  const lifeMonths = wholeOf(draft.lifeMonths, 1, 1200);
  if (lifeMonths === null) return fail("lifeMonths", "Whole months, 1 to 1200");
  const rateBp = draft.method === "reducing_balance" ? rateOf(draft.rate) : null;
  if (draft.method === "reducing_balance" && rateBp === null)
    return fail("rate", "A yearly rate above 0, up to 100%");
  const taxRateBp = draft.taxBook ? rateOf(draft.taxRate) : null;
  if (draft.taxBook && taxRateBp === null)
    return fail("taxRate", "The Income Tax rate for this kind of asset");
  if (draft.funding === "supplier" && !draft.supplierId)
    return fail("supplierId", "Choose the supplier it was bought from");
  if (draft.funding === "cash" && !draft.cashAccountId)
    return fail("cashAccountId", "Choose where it was paid from");
  return {
    body: {
      code: draft.code.trim(),
      name: draft.name.trim(),
      category: draft.category.trim(),
      branchId: draft.branchId,
      acquiredOn: draft.acquiredOn,
      costPaisa: draft.cost,
      salvagePaisa: salvage,
      method: draft.method,
      lifeMonths,
      rateBp,
      taxMethod: draft.taxBook ? draft.taxMethod : null,
      taxRateBp,
      taxCostCapPaisa: draft.taxBook ? draft.taxCap : null,
      assetAccountId: draft.assetAccountId || null,
      serialNo: draft.serialNo.trim() || null,
      note: draft.note.trim() || null,
      funding:
        draft.funding === "supplier"
          ? { source: "supplier", supplierId: draft.supplierId }
          : draft.funding === "cash"
            ? { source: "cash", cashAccountId: draft.cashAccountId }
            : { source: "capital" },
    },
  };
}

/**
 * What the accounts book takes in the first month, after a year, and how long until the book
 * value reaches salvage — the shared depreciation maths on the form's values.
 */
export function depreciationPreview(
  body: Pick<
    CreateFixedAssetBody,
    "costPaisa" | "salvagePaisa" | "method" | "lifeMonths" | "rateBp" | "acquiredOn"
  >,
): { firstMonthPaisa: number; firstYearPaisa: number; bookAfterYearPaisa: number } {
  const startMonth = monthOf(body.acquiredOn);
  const basis = {
    basisPaisa: body.costPaisa,
    salvagePaisa: body.salvagePaisa ?? 0,
    method: body.method,
    lifeMonths: body.method === "straight_line" ? body.lifeMonths : null,
    rateBp: body.rateBp ?? null,
    startMonth,
  };
  const monthAfter = (months: number) => {
    const [year, month] = startMonth.split("-").map(Number) as [number, number];
    const index = year * 12 + (month - 1) + months - 1;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  };
  const first = depreciationThrough(basis, startMonth);
  const year = depreciationThrough(basis, monthAfter(12));
  return {
    firstMonthPaisa: first,
    firstYearPaisa: year,
    bookAfterYearPaisa: body.costPaisa - year,
  };
}

export interface LoanDraft {
  readonly code: string;
  readonly type: LoanType;
  readonly lender: string;
  readonly branchId: string;
  readonly principal: Paisa | null;
  readonly rate: string;
  readonly startOn: string;
  readonly termMonths: string;
  /** D-159 (Q-FIN1): equal monthly instalments (default) or equal principal plus interest. */
  readonly repaymentMethod: LoanRepaymentMethod;
  readonly cashAccountId: string;
  readonly liabilityAccountId: string;
  readonly note: string;
}

/** The loan as the API takes it (without its id), or the first problem and its field. */
export function loanBody(
  draft: LoanDraft,
): { body: Omit<CreateLoanBody, "id"> } | { problem: Problem } {
  const fail = (field: string, message: string) => ({ problem: { field, message } });
  if (draft.code.trim() === "") return fail("code", "Give the loan a code");
  if (!/^[A-Za-z0-9][A-Za-z0-9-/]*$/.test(draft.code.trim()))
    return fail("code", "Letters, digits, - and / only");
  if (draft.lender.trim() === "") return fail("lender", "Who lent it");
  if (draft.principal === null || draft.principal <= 0)
    return fail("principal", "Enter the amount borrowed");
  let rateBp = 0;
  if (draft.rate.trim() !== "") {
    try {
      rateBp = parsePercentBp(draft.rate);
    } catch {
      return fail("rate", "A yearly rate, 0 to 100%");
    }
    if (rateBp > 10_000) return fail("rate", "A yearly rate, 0 to 100%");
  }
  if (!draft.startOn) return fail("startOn", "Enter when the money came in");
  const termMonths = wholeOf(draft.termMonths, 1, 600);
  if (termMonths === null) return fail("termMonths", "Whole months, 1 to 600");
  if (!draft.cashAccountId) return fail("cashAccountId", "Choose where the money came in");
  return {
    body: {
      code: draft.code.trim(),
      type: draft.type,
      lender: draft.lender.trim(),
      branchId: draft.branchId || null,
      principalPaisa: draft.principal,
      rateBp,
      startOn: draft.startOn,
      termMonths,
      repaymentMethod: draft.repaymentMethod,
      cashAccountId: draft.cashAccountId,
      liabilityAccountId: draft.liabilityAccountId || null,
      note: draft.note.trim() || null,
    },
  };
}
