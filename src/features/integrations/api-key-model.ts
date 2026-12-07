import {
  API_KEY_SCOPES,
  PERMISSION_GROUPS,
  permissionInfo,
  type ApiKeyDto,
  type ApiKeyScope,
} from "@supershop/shared";
import { z } from "zod";

/**
 * INT-05 (D-183): API keys for connected systems — the issue form's checks and body, the scopes
 * grouped the way the role screen groups permissions, and the IP list typed as free text.
 */

export type Tone = "neutral" | "primary" | "success" | "warning" | "destructive" | "info";

export const API_KEY_STATUS_TONES: Readonly<Record<ApiKeyDto["status"], Tone>> = {
  active: "success",
  revoked: "destructive",
  expired: "neutral",
};

export const API_KEY_STATUS_LABELS: Readonly<Record<ApiKeyDto["status"], string>> = {
  active: "Active",
  revoked: "Revoked",
  expired: "Expired",
};

export const NAME_MAX = 80;
export const MAX_KEY_DAYS = 730;
export const MAX_IPS = 50;

/** How long the key works: preset day counts, a custom count, or no expiry (not recommended). */
export const EXPIRY_CHOICES = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "180 days" },
  { value: "365", label: "1 year" },
  { value: "730", label: "2 years" },
  { value: "custom", label: "Another number of days" },
  { value: "none", label: "Never (not recommended)" },
] as const;
export type ExpiryChoice = (typeof EXPIRY_CHOICES)[number]["value"];

export interface ApiKeyForm {
  readonly name: string;
  readonly scopes: readonly string[];
  /** True: every branch the issuer works in; false: only `branchIds`. */
  readonly allBranches: boolean;
  readonly branchIds: readonly string[];
  readonly expiry: ExpiryChoice;
  readonly customDays: string;
  /** Exact addresses separated by commas, spaces or new lines; empty = anywhere. */
  readonly allowedIps: string;
}

export const EMPTY_API_KEY: ApiKeyForm = {
  name: "",
  scopes: [],
  allBranches: true,
  branchIds: [],
  expiry: "365",
  customDays: "",
  allowedIps: "",
};

const ipSchema = z.union([z.ipv4(), z.ipv6()]);

/** The addresses typed, split on commas and white space, without repeats. */
export function parseIps(text: string): string[] {
  return [
    ...new Set(
      text
        .split(",")
        .flatMap((part) => part.split("\n"))
        .flatMap((part) => part.split(" "))
        .flatMap((part) => part.split("\t"))
        .map((part) => part.trim())
        .filter((part) => part.length > 0),
    ),
  ];
}

const isWholeNumber = (text: string) => text.trim() !== "" && Number.isInteger(Number(text));

/** The days the key works for, or null for no expiry (only valid when the form has no problems). */
export function expiryDays(form: Pick<ApiKeyForm, "expiry" | "customDays">): number | null {
  if (form.expiry === "none") return null;
  if (form.expiry === "custom") return Number(form.customDays);
  return Number(form.expiry);
}

/** The form's problems by field. */
export function apiKeyProblems(form: ApiKeyForm): Record<string, string> {
  const problems: Record<string, string> = {};
  const name = form.name.trim();
  if (!name) problems.name = "Name the system that will use the key";
  else if (name.length > NAME_MAX) problems.name = `At most ${NAME_MAX} characters`;
  if (form.scopes.length === 0) problems.scopes = "Choose at least one thing the key may do";
  if (!form.allBranches && form.branchIds.length === 0) problems.branchIds = "Choose a branch";
  if (form.expiry === "custom") {
    const days = Number(form.customDays);
    if (!isWholeNumber(form.customDays) || days < 1 || days > MAX_KEY_DAYS)
      problems.customDays = `A whole number of days from 1 to ${MAX_KEY_DAYS}`;
  }
  const ips = parseIps(form.allowedIps);
  const bad = ips.filter((ip) => !ipSchema.safeParse(ip).success);
  if (bad.length > 0) problems.allowedIps = `Not an IP address: ${bad.join(", ")}`;
  else if (ips.length > MAX_IPS) problems.allowedIps = `At most ${MAX_IPS} addresses`;
  return problems;
}

/** The `POST /api-keys` body. */
export function apiKeyBody(id: string, form: ApiKeyForm) {
  return {
    id,
    name: form.name.trim(),
    scopes: API_KEY_SCOPES.filter((scope) => form.scopes.includes(scope)),
    branchIds: form.allBranches ? null : [...form.branchIds],
    expiresInDays: expiryDays(form),
    allowedIps: parseIps(form.allowedIps),
  };
}

export interface ScopeGroup {
  readonly key: string;
  readonly label: string;
  readonly scopes: readonly {
    readonly value: ApiKeyScope;
    readonly label: string;
    readonly held: boolean;
  }[];
}

/**
 * The scopes a key may be given, grouped like the role screen. A scope the issuer does not hold is
 * marked: the API refuses to grant it (a key never has more rights than the person who issued it).
 */
export function scopeGroups(held: (scope: ApiKeyScope) => boolean): ScopeGroup[] {
  return PERMISSION_GROUPS.flatMap((group) => {
    const scopes = API_KEY_SCOPES.filter((scope) => permissionInfo(scope).group === group.key);
    if (scopes.length === 0) return [];
    return [
      {
        key: group.key,
        label: group.label,
        scopes: scopes.map((scope) => ({
          value: scope,
          label: permissionInfo(scope).label,
          held: held(scope),
        })),
      },
    ];
  });
}

/** "3 of 32 rights" for lists. */
export const scopesText = (key: Pick<ApiKeyDto, "scopes">) =>
  `${key.scopes.length} of ${API_KEY_SCOPES.length} rights`;
