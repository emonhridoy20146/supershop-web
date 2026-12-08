import { isMinorOn } from "@supershop/shared";

/**
 * CUS-07 and CUS-13 (D-197): the consent ticks on the customer form. A tick turned on for a
 * customer under the guardian age needs a parent or guardian. The guardian age is a setting that
 * is never below 18, so a customer under 18 is always asked; between 18 and the setting, the
 * server's `GUARDIAN_CONSENT_REQUIRED` answer opens the guardian fields.
 */

/** `sms.guardianAge` can never be lower than this. */
export const LEAST_GUARDIAN_AGE = 18;

export interface ConsentTicks {
  readonly marketing: boolean;
  readonly loyalty: boolean;
}

/** Whether the form must ask for the guardian before saving. */
export function asksGuardian(input: {
  readonly birthDate: string;
  readonly today: string;
  /** The server already said this customer needs one. */
  readonly serverAsks: boolean;
  readonly before: ConsentTicks;
  readonly now: ConsentTicks;
}): boolean {
  const turnedOn =
    (input.now.marketing && !input.before.marketing) ||
    (input.now.loyalty && !input.before.loyalty);
  if (!turnedOn) return false;
  return input.serverAsks || isMinorOn(input.birthDate || null, input.today, LEAST_GUARDIAN_AGE);
}
