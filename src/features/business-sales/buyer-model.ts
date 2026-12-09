/** The buyer form on a business customer's page (B2B-03): who may order, and in what role. */
import { normalizeBdPhone, type BuyerRole } from "@supershop/shared";

export interface BuyerForm {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly role: BuyerRole;
}

export const emptyBuyer: BuyerForm = { name: "", phone: "", email: "", role: "buyer" };

/**
 * A plain email check, enough to catch typing slips: "a@b.co" matches, "a@b" does not.
 * https://regex101.com/?regex=%5E%5B%5E%5Cs%40%5D%2B%40%5B%5E%5Cs%40%5D%2B%5C.%5B%5E%5Cs%40%5D%2B%24&testString=a%40b.co
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The phone is the buyer's sign-in, so it is set once, when the buyer is added. */
export function buyerProblems(form: BuyerForm, adding: boolean): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!form.name.trim()) problems.name = "Enter the buyer's name";
  if (adding && !normalizeBdPhone(form.phone))
    problems.phone = "Enter a Bangladeshi mobile number, e.g. 01712 345678";
  if (form.email.trim() && !EMAIL.test(form.email.trim())) problems.email = "Enter a valid email";
  return problems;
}

export function addBuyerBody(form: BuyerForm, id: string) {
  return {
    id,
    name: form.name.trim(),
    phone: normalizeBdPhone(form.phone) ?? form.phone.trim(),
    email: form.email.trim() || null,
    role: form.role,
  };
}

export function editBuyerBody(form: BuyerForm) {
  return { name: form.name.trim(), email: form.email.trim() || null, role: form.role };
}
