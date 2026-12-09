import { normaliseRecoveryCode, type SecondStepMethod } from "@supershop/shared";

/** A 6-digit code: matches "042917", rejects "42917" and "04291a". https://regex101.com/?regex=%5E%5Cd%7B6%7D%24 */
const SIX_DIGITS = /^\d{6}$/;
/** Not a digit, for cleaning a typed code: "04 29-17" keeps "042917". https://regex101.com/?regex=%5CD */
const NOT_DIGIT = /\D/g;
/** Not a base-32 letter or digit, nor the dash: "k7qpm 2xwrd" keeps "K7QPM2XWRD". https://regex101.com/?regex=%5B%5EA-Z0-9-%5D */
const NOT_RECOVERY = /[^A-Z0-9-]/g;

const CODE_DIGITS = 6;
/** Two groups of five and the dash between them (`K7QPM-2XWRD`). */
const RECOVERY_TYPED_MAX = 11;
const RECOVERY_LENGTH = 10;
/**
 * Four characters with more after them, for spacing a secret: in "JBSWY3DP" it matches "JBSW"
 * (followed by "Y3DP") but not the last group "Y3DP". https://regex101.com/?regex=(.%7B4%7D)(%3F%3D.)&flags=g
 */
const GROUP_OF_FOUR = /(.{4})(?=.)/g;

/** What each way of answering the second step says (AUTH-03, AUTH-13, OPS-10). */
export const METHOD_TEXT: Readonly<
  Record<SecondStepMethod, { title: string; label: string; switchTo: string; wrong: string }>
> = {
  sms: {
    title: "Enter the code",
    label: "Code from the SMS",
    switchTo: "Send a code by SMS instead",
    wrong: "That code is wrong or has expired. Check the SMS, or send a new code.",
  },
  totp: {
    title: "Enter the code from your app",
    label: "Code from the authenticator app",
    switchTo: "Use the authenticator app",
    wrong: "That code is wrong or was already used. Wait for the next code in the app.",
  },
  recovery_code: {
    title: "Use a recovery code",
    label: "Recovery code",
    switchTo: "Use a recovery code",
    wrong: "That recovery code is wrong or was already used.",
  },
};

/** The line under the title: where the code comes from. */
export function methodHint(method: SecondStepMethod, phoneHint: string | null): string {
  if (method === "totp")
    return "Open the authenticator app on your phone and type the 6-digit code it shows for SuperShop.";
  if (method === "recovery_code")
    return "Type one of the recovery codes you saved when you set the app up. Each code works once.";
  return phoneHint
    ? `We sent a 6-digit code by SMS to ${phoneHint}.`
    : "A 6-digit code goes by SMS to your mobile.";
}

/** What may be typed: digits for a 6-digit code; letters, digits and the dash for a recovery code. */
export function cleanCode(method: SecondStepMethod, typed: string): string {
  if (method === "recovery_code")
    return typed.toUpperCase().replace(NOT_RECOVERY, "").slice(0, RECOVERY_TYPED_MAX);
  return typed.replace(NOT_DIGIT, "").slice(0, CODE_DIGITS);
}

/** Why the code cannot be sent yet, or null. The API checks the same. */
export function codeProblem(method: SecondStepMethod, code: string): string | null {
  if (method === "recovery_code") {
    return normaliseRecoveryCode(code).length === RECOVERY_LENGTH
      ? null
      : "Enter a recovery code, like K7QPM-2XWRD";
  }
  return SIX_DIGITS.test(code) ? null : "Enter the 6-digit code";
}

/** The other ways offered, in the order the API lists them. */
export function otherMethods(
  methods: readonly SecondStepMethod[],
  current: SecondStepMethod,
): SecondStepMethod[] {
  return methods.filter((method) => method !== current);
}

/** The recovery codes as a text file to keep. */
export function recoveryCodesFile(
  codes: readonly string[],
  account: string,
  madeAt: string,
): string {
  return [
    `SuperShop recovery codes for ${account}`,
    `Made ${madeAt}. Each code signs you in once when the authenticator app is not at hand.`,
    "Making new codes stops these from working.",
    "",
    ...codes,
    "",
  ].join("\n");
}

/** The setup secret in groups of four, easier to type into an app by hand. */
export function groupedSecret(secret: string): string {
  return secret.replace(GROUP_OF_FOUR, "$1 ");
}
