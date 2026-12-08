import {
  formatBDT,
  paisa,
  pointsWorthPaisa,
  subtractPaisa,
  wholePointsFor,
  type ChangeCreditTarget,
  type PosChangeCreditSettingsDto,
} from "@supershop/shared";

/**
 * POS-27 (D-195): part of the change kept for the customer in their wallet or as loyalty
 * points instead of handed back. The server checks it again (`CHANGE_CREDIT_INVALID`); this
 * only answers the cashier at once.
 */

export type KeepChoice = "cash" | ChangeCreditTarget;

export interface KeepRules {
  readonly settings: PosChangeCreditSettingsDto | undefined;
  /** One point's value when redeemed; null when the loyalty programme is off. */
  readonly redeemValuePaisa: number | null;
}

/** What the cashier may offer: nothing without the branch's rule or without change. */
export function keepChoices(rules: KeepRules, changePaisa: number): KeepChoice[] {
  if (!rules.settings?.enabled || rules.settings.maxPaisa <= 0 || changePaisa <= 0) return [];
  return rules.redeemValuePaisa ? ["cash", "wallet", "points"] : ["cash", "wallet"];
}

/** The most that may be kept: the change, up to the branch's limit. */
export function keepLimit(rules: KeepRules, changePaisa: number): number {
  return Math.min(changePaisa, rules.settings?.maxPaisa ?? 0);
}

/** What is offered at first: as much as may be kept; for points, in whole points. */
export function defaultKeep(choice: KeepChoice, rules: KeepRules, changePaisa: number): number {
  const limit = keepLimit(rules, changePaisa);
  if (choice === "cash") return 0;
  if (choice === "wallet" || !rules.redeemValuePaisa) return limit;
  const points = Number(BigInt(limit) / BigInt(rules.redeemValuePaisa));
  return pointsWorthPaisa(points, rules.redeemValuePaisa);
}

/** Why this cannot be kept, or null. */
export function keepProblem(input: {
  readonly choice: KeepChoice;
  readonly amountPaisa: number | null;
  readonly changePaisa: number;
  readonly hasCustomer: boolean;
  readonly rules: KeepRules;
}): string | null {
  if (input.choice === "cash") return null;
  if (!input.hasCustomer) return "Attach the customer first: change is kept on their account";
  if (input.amountPaisa === null || input.amountPaisa <= 0) return "Enter the amount to keep";
  if (input.amountPaisa > input.changePaisa) return "That is more than the change";
  const max = input.rules.settings?.maxPaisa ?? 0;
  if (input.amountPaisa > max)
    return `At most ${formatBDT(paisa(max))} may be kept; hand back the rest in cash`;
  if (input.choice === "points") {
    const value = input.rules.redeemValuePaisa;
    if (!value) return "The loyalty programme is off";
    if (wholePointsFor(input.amountPaisa, value) === null)
      return `Points are kept whole: use a multiple of ${formatBDT(paisa(value))}`;
  }
  return null;
}

/** The request for the sale body, or null to hand all the change back. */
export function changeCreditOf(
  choice: KeepChoice,
  amountPaisa: number | null,
): { readonly to: ChangeCreditTarget; readonly amountPaisa: number } | null {
  if (choice === "cash" || amountPaisa === null || amountPaisa <= 0) return null;
  return { to: choice, amountPaisa };
}

/** "Hand back ৳3.00 in cash" — what is left after keeping. */
export function handBackText(changePaisa: number, keptPaisa: number): string {
  const back = subtractPaisa(paisa(changePaisa), paisa(Math.min(keptPaisa, changePaisa)));
  return back > 0 ? `Hand back ${formatBDT(back)} in cash` : "Nothing to hand back";
}

/** "5 points" for an amount kept as points, or null. */
export function keptPointsText(amountPaisa: number | null, rules: KeepRules): string | null {
  if (amountPaisa === null || !rules.redeemValuePaisa) return null;
  const points = wholePointsFor(amountPaisa, rules.redeemValuePaisa);
  if (points === null) return null;
  return `${points} ${points === 1 ? "point" : "points"}`;
}
