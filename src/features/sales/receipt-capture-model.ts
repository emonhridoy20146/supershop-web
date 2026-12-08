import { isBdMobile, normalizeBdPhone, type EReceiptChannel } from "@supershop/shared";

/** POS-33 (D-195): what stops the customer's answer on the display QR page, or null. */
export function captureProblem(form: {
  channel: EReceiptChannel;
  phone: string;
  email: string;
}): string | null {
  if (form.channel === "email") {
    const email = form.email.trim();
    const at = email.indexOf("@");
    return at > 0 && email.indexOf(".", at) > at + 1 && !email.includes(" ")
      ? null
      : "Enter your e-mail address, such as name@mail.com";
  }
  const phone = normalizeBdPhone(form.phone.trim());
  return phone !== null && isBdMobile(phone)
    ? null
    : "Enter your mobile number, such as 01712-345678";
}
