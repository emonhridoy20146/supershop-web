import {
  E_RECEIPT_CHANNEL_LABELS,
  isBdMobile,
  normalizeBdPhone,
  type EReceiptChannel,
  type EReceiptDto,
  type ReceiptCaptureDto,
} from "@supershop/shared";

/** POS-33 (D-195): sending the receipt link by WhatsApp, e-mail or SMS from the counter. */

/** "auto": the branch's channel order (`receipt.eReceiptChannels`). */
export type ChannelChoice = EReceiptChannel | "auto";

export interface EReceiptForm {
  readonly channel: ChannelChoice;
  readonly phone: string;
  readonly email: string;
}

/** Loose check; the server validates the address for real. */
function looksLikeEmail(value: string): boolean {
  const at = value.indexOf("@");
  return at > 0 && value.indexOf(".", at) > at + 1 && !value.includes(" ");
}

/** What stops sending, or null. With a customer on the bill, both may be left empty. */
export function eReceiptProblem(form: EReceiptForm, hasCustomer: boolean): string | null {
  const phone = form.phone.trim();
  const email = form.email.trim();
  if (phone !== "") {
    const normalised = normalizeBdPhone(phone);
    if (normalised === null || !isBdMobile(normalised))
      return "Enter a Bangladeshi mobile number, such as 01712-345678";
  }
  if (email !== "" && !looksLikeEmail(email))
    return "Enter an e-mail address, such as name@mail.com";
  if (form.channel === "email" && email === "" && !hasCustomer) return "Enter the e-mail address";
  if (form.channel !== "email" && form.channel !== "auto" && phone === "" && !hasCustomer)
    return "Enter the mobile number";
  if (phone === "" && email === "" && !hasCustomer)
    return "Enter a mobile number or an e-mail address";
  return null;
}

/** The request body for `POST /sales/:id/e-receipt`. */
export function eReceiptBody(form: EReceiptForm): {
  channels?: EReceiptChannel[];
  phone?: string;
  email?: string;
} {
  const phone = form.phone.trim() === "" ? null : normalizeBdPhone(form.phone.trim());
  const email = form.email.trim();
  return {
    ...(form.channel === "auto" ? {} : { channels: [form.channel] }),
    ...(phone ? { phone } : {}),
    ...(email ? { email } : {}),
  };
}

/** What the counter says after sending: sent and how, or why not. */
export function eReceiptOutcome(result: Pick<EReceiptDto, "channel" | "attempts">): {
  readonly sent: boolean;
  readonly text: string;
} {
  if (result.channel) {
    return { sent: true, text: `Receipt link sent by ${E_RECEIPT_CHANNEL_LABELS[result.channel]}` };
  }
  const tried = result.attempts.map(
    (attempt) => `${E_RECEIPT_CHANNEL_LABELS[attempt.channel]} ${attempt.status.replace("_", " ")}`,
  );
  return {
    sent: false,
    text:
      tried.length > 0
        ? `Not sent (${tried.join(", ")}); print a copy instead`
        : "Not sent; print a copy instead",
  };
}

/** The line under the display QR while the counter waits for the customer. */
export function captureText(
  capture: Pick<ReceiptCaptureDto, "status" | "channel" | "address">,
): string {
  switch (capture.status) {
    case "open":
      return "Waiting for the customer to scan the QR on the display…";
    case "captured":
      return `The customer chose ${capture.channel ? E_RECEIPT_CHANNEL_LABELS[capture.channel] : "a channel"}${capture.address ? ` to ${capture.address}` : ""}`;
    case "used":
      return "This QR has already been used";
    default:
      return "The QR has expired; show a new one";
  }
}
