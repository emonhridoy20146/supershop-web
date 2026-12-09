/**
 * Checks a value typed on the rules page against the setting's schema. It brings the whole
 * settings catalogue with its schemas, so the page loads it on the first save (05 §11).
 */
import {
  parsePercentBp,
  parseQty,
  SETTING_DEFINITIONS,
  type Paisa,
  type RepaymentBankAccount,
} from "@supershop/shared";
import { IP_ALLOWLIST_ERROR, ROLE_LIFETIMES_ERROR } from "./access-rules-model";
import { CONFIG_ERRORS } from "./config-fields";
import { isConfigKind, NUMERIC_CHOICES, STRUCTURED, type Kind } from "./operating-rules";
import { BANK_ACCOUNT_FIELD_LABELS } from "./structured-settings-model";
import { TICKET_SLA_ERROR } from "./ticket-sla-model";

/**
 * Digits only: "12" passes, "1.5" and "-3" do not.
 * Try it: https://regex101.com/?regex=%5E%5Cd%2B%24&testString=12%0A1.5%0A-3
 */
const WHOLE_NUMBER = /^\d+$/;

/** The merchant account's fields, to name the one the schema refused. */
const QR_FIELD_LABELS: Readonly<Record<string, string>> = {
  tag: "Account tag",
  guid: "Acquirer id",
  merchantId: "Merchant id",
  mcc: "Category code",
  merchantName: "Merchant name",
  city: "City",
  subMerchantId: "Outlet (sub-merchant) id",
};

/** The value typed in the editor, as the setting stores it; an error message when it is not valid. */
export function parseSettingInput(
  key: string,
  kind: Kind,
  text: string,
  money: Paisa | null,
  structured?: unknown,
): { value?: unknown; error?: string } {
  let value: unknown;
  if (STRUCTURED.has(kind)) value = structured;
  else if (kind === "money") value = money;
  else if (kind === "percent") {
    try {
      value = parsePercentBp(text);
    } catch {
      return { error: "Write a percentage, e.g. 10 or 12.5" };
    }
  } else if (kind === "qty") {
    try {
      value = parseQty(text);
    } catch {
      return { error: "Write a quantity, e.g. 1 or 0.5" };
    }
  } else if (kind === "number") {
    if (!WHOLE_NUMBER.test(text.trim())) return { error: "Enter a whole number" };
    value = Number(text);
  } else if (kind === "choice") value = NUMERIC_CHOICES.has(key) ? Number(text) : text;
  else if (kind === "warehouse") value = text;
  else value = text.trim();
  const definition = SETTING_DEFINITIONS[key as keyof typeof SETTING_DEFINITIONS];
  const parsed = definition.schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (kind === "accounts" && issue && issue.path.length > 1) {
      const field = issue.path[1];
      const message =
        field === "label" && issue.code === "too_small"
          ? "give it a label"
          : field === "number" && issue.code === "too_small"
            ? "enter the number"
            : issue.message;
      return { error: `Line ${Number(issue.path[0]) + 1}: ${message}` };
    }
    if (kind === "geofence")
      return {
        error:
          "Latitude 20–27, longitude 88–93 and a radius of 20–2,000 metres, or clear all three",
      };
    if (kind === "grades") return { error: "Write each grade as a percentage from 0 to 200" };
    if (kind === "railLimits") return { error: "Enter all three amounts" };
    if (kind === "bankAccount") {
      const field = String(issue?.path[0] ?? "") as keyof RepaymentBankAccount;
      return {
        error: `${BANK_ACCOUNT_FIELD_LABELS[field] ?? "Bank account"}: fill it in`,
      };
    }
    if (kind === "settlementAccount") return { error: "Choose an active bank account" };
    if (kind === "intakeBranch" || kind === "pilotBranch") return { error: "Choose a branch" };
    if (kind === "qrMerchant") {
      const field = String(issue?.path[0] ?? "");
      return {
        error: `${QR_FIELD_LABELS[field] ?? "Merchant account"}: ${issue?.message ?? "check it"}`,
      };
    }
    if (kind === "matchTolerance")
      return { error: "A cost tolerance of 0 to 50 % and an amount, or 0" };
    if (kind === "dock")
      return {
        error:
          issue?.path[0] === "closesAt"
            ? "Closing must be after opening"
            : "1–20 bays, slots of 15–240 minutes, and booking 1–90 days ahead",
      };
    if (kind === "coldMonitoring")
      return {
        error:
          "A margin of 0.1–20 °C, escalation after 5–1,440 minutes and a grace of 0–240 minutes",
      };
    if (kind === "productionPlanning")
      return { error: "1 to 12 weeks, and a margin of 0 to 100 %" };
    if (kind === "ticketSla") return { error: TICKET_SLA_ERROR };
    if (kind === "ipAllowList") return { error: IP_ALLOWLIST_ERROR };
    if (kind === "roleLifetimes") return { error: ROLE_LIFETIMES_ERROR };
    if (kind === "sendWindow")
      return { error: "Choose both times; the window ends after it starts, on the same day" };
    if (isConfigKind(kind)) return { error: CONFIG_ERRORS[kind] };
    if (kind === "coldDispatch")
      return {
        error:
          issue?.path[0] === "chilledMaxDeci"
            ? "The highest chilled temperature must be above the lowest"
            : "A check counts for 5–480 minutes; temperatures from −40 to 60 °C",
      };
    if (issue && "minimum" in issue) return { error: `At least ${String(issue.minimum)}` };
    if (issue && "maximum" in issue) return { error: `At most ${String(issue.maximum)}` };
    return { error: issue?.message ?? "Check the value" };
  }
  return { value: parsed.data };
}
