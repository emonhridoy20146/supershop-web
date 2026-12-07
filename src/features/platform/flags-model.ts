import {
  FEATURE_FLAG_CATALOGUE,
  type FeatureFlagDto,
  type FeatureFlagKey,
} from "@supershop/shared";

/**
 * OPS-05 (D-184): feature flags. A flag has a business-wide state and, per branch, an exception
 * that turns it on or off there; a branch without one follows the business.
 */

/** What a branch does with the flag on the edit form. */
export type BranchChoice = "follow" | "on" | "off";

export interface FlagForm {
  readonly enabled: boolean;
  readonly branches: Readonly<Record<string, BranchChoice>>;
  readonly note: string;
}

export function flagForm(
  flag: FeatureFlagDto,
  branches: readonly { readonly id: string }[],
): FlagForm {
  const exceptions = new Map(flag.branches.map((entry) => [entry.branch.id, entry.enabled]));
  const choiceOf = (id: string): BranchChoice => {
    const enabled = exceptions.get(id);
    if (enabled === undefined) return "follow";
    return enabled ? "on" : "off";
  };
  return {
    enabled: flag.enabled,
    branches: Object.fromEntries(branches.map((branch) => [branch.id, choiceOf(branch.id)])),
    note: "",
  };
}

export function flagProblems(form: FlagForm): Record<string, string> {
  return form.note.trim() ? {} : { note: "Say why, for the audit log" };
}

/** The PUT body: only branches that differ are sent, as the exception list (it replaces all). */
export function flagBody(form: FlagForm) {
  return {
    enabled: form.enabled,
    branches: Object.entries(form.branches)
      .filter(([, choice]) => choice !== "follow")
      .map(([branchId, choice]) => ({ branchId, enabled: choice === "on" })),
    note: form.note.trim(),
  };
}

/** "On everywhere", "Off, on at Main branch", "On, off at 2 branches". */
export function flagSummary(flag: Pick<FeatureFlagDto, "enabled" | "branches">): string {
  const state = flag.enabled ? "On" : "Off";
  const different = flag.branches.filter((entry) => entry.enabled !== flag.enabled);
  if (different.length === 0) return `${state} everywhere`;
  const other = flag.enabled ? "off" : "on";
  const where =
    different.length === 1
      ? (different[0]?.branch.name ?? "1 branch")
      : `${different.length} branches`;
  return `${state}, ${other} at ${where}`;
}

/** Who enforces it, in words. */
export const enforcedText = (enforcedBy: FeatureFlagDto["enforcedBy"]) =>
  enforcedBy === "api"
    ? "The server refuses or leaves the feature out when it is off"
    : "Only hides screens in the back office when it is off";

/** A flag's state before the API answers: its catalogue default. */
export const defaultOf = (key: FeatureFlagKey) => FEATURE_FLAG_CATALOGUE[key].defaultEnabled;
