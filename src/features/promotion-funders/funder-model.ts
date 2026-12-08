import type {
  CreatePromotionFunderBody,
  PromotionFunderDto,
  PromotionFunderKind,
  UpdatePromotionFunderBody,
} from "@supershop/shared";

/**
 * PRC-15 / PRC-16 (D-191): the banks and MFS providers that pay for promotions, as the register
 * screen edits them. Pure; the screen calls these.
 */

export const PROMOTION_FUNDERS = "/promotions/funders";

export interface FunderForm {
  code: string;
  name: string;
  kind: PromotionFunderKind;
  contactName: string;
  phone: string;
  claimEmail: string;
  bins: string;
  acceptsRewardPoints: boolean;
  isActive: boolean;
}

export const emptyFunder: FunderForm = {
  code: "",
  name: "",
  kind: "bank",
  contactName: "",
  phone: "",
  claimEmail: "",
  bins: "",
  acceptsRewardPoints: false,
  isActive: true,
};

/** BIN prefixes typed one per line, or separated by commas or spaces. */
export function parseBins(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

export function funderFormOf(funder: PromotionFunderDto): FunderForm {
  return {
    code: funder.code,
    name: funder.name,
    kind: funder.kind,
    contactName: funder.contactName ?? "",
    phone: funder.phone ?? "",
    claimEmail: funder.claimEmail ?? "",
    bins: funder.cardBinPrefixes.join("\n"),
    acceptsRewardPoints: funder.acceptsRewardPoints,
    isActive: funder.isActive,
  };
}

/** Problems the form can see before sending; the server checks everything again. */
export function funderProblems(form: FunderForm): Partial<Record<keyof FunderForm, string>> {
  const problems: Partial<Record<keyof FunderForm, string>> = {};
  if (form.code.trim() === "") problems.code = "Enter a short code, e.g. EBL or BKASH";
  if (form.name.trim() === "") problems.name = "Enter the name";
  const bins = parseBins(form.bins);
  if (form.kind === "bank") {
    const bad = bins.find((bin) => !/^\d{4,8}$/.test(bin));
    if (bad) problems.bins = `"${bad}" is not 4 to 8 digits`;
    else if (new Set(bins).size !== bins.length) problems.bins = "A BIN is listed twice";
    else if (form.acceptsRewardPoints && bins.length === 0)
      problems.bins = "Give the bank's card BINs: a redemption is matched to the bank by the card";
  }
  return problems;
}

const blank = (text: string): string | null => (text.trim() === "" ? null : text.trim());

/** The fields as the API takes them; an MFS provider carries no BINs or reward points. */
function fieldsOf(form: FunderForm) {
  const bank = form.kind === "bank";
  return {
    name: form.name.trim(),
    contactName: blank(form.contactName),
    phone: blank(form.phone),
    claimEmail: blank(form.claimEmail),
    cardBinPrefixes: bank ? parseBins(form.bins) : [],
    acceptsRewardPoints: bank && form.acceptsRewardPoints,
    isActive: form.isActive,
  };
}

export function createFunderBody(id: string, form: FunderForm): CreatePromotionFunderBody {
  return { id, code: form.code.trim().toUpperCase(), kind: form.kind, ...fieldsOf(form) };
}

/** Only what changed, with the stale-write guard. */
export function updateFunderBody(
  funder: PromotionFunderDto,
  form: FunderForm,
): UpdatePromotionFunderBody | null {
  const next = fieldsOf({ ...form, kind: funder.kind });
  const before = fieldsOf({ ...funderFormOf(funder), kind: funder.kind });
  const changed = Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]),
    ),
  );
  if (Object.keys(changed).length === 0) return null;
  return { ...changed, ifUnmodifiedSince: funder.updatedAt };
}

/** "3 card BINs · takes reward points", or what an MFS provider is for. */
export function funderSummary(funder: PromotionFunderDto): string {
  if (funder.kind === "mfs") return "Wallet offers";
  const bins = funder.cardBinPrefixes.length;
  const parts = [bins === 0 ? "No card BINs" : `${bins} card BIN${bins === 1 ? "" : "s"}`];
  if (funder.acceptsRewardPoints) parts.push("takes reward points");
  return parts.join(" · ");
}
