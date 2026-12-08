import { isBdMobile, normalizeBdPhone } from "@supershop/shared";
import { useState } from "react";
import type { PaidBill } from "../offline";
import { errorText, type PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosField, PosInput } from "../ui/field";

/** Why the number cannot take the SMS, or null. */
export function receiptSmsProblem(phone: string): string | null {
  if (!phone.trim()) return "Enter the customer's mobile number";
  const normalised = normalizeBdPhone(phone);
  return normalised !== null && isBdMobile(normalised)
    ? null
    : "Enter a Bangladeshi mobile number, such as 01712-345678";
}

/** What the counter says after the link was made: sent, or why not. */
export function receiptSmsOutcome(
  status: string | undefined,
  /** NTF-07 (D-212): the link goes by WhatsApp first when the shop has it on. */
  channel?: "whatsapp" | "sms",
): {
  readonly sent: boolean;
  readonly text: string;
} {
  if (status === "sent" || status === "delivered" || status === "queued")
    return {
      sent: true,
      text: channel === "whatsapp" ? "Receipt link sent by WhatsApp" : "Receipt link sent by SMS",
    };
  if (status === "skipped")
    return { sent: false, text: "Not sent: this month's SMS budget is used up" };
  return { sent: false, text: "The SMS could not be sent; print a copy instead" };
}

/** POS-08: the paid bill's receipt link, sent to the customer's phone by SMS. */
function SmsReceiptDialogBody({
  pos,
  bill,
  open,
  onOpenChange,
}: {
  pos: PosController;
  bill: PaidBill;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async () => {
    const problem = receiptSmsProblem(phone);
    if (problem) return setError(problem);
    setPending(true);
    try {
      const link = await pos.source.receiptLink(bill.id, phone.trim());
      const outcome = receiptSmsOutcome(link.sms?.status, link.sms?.channel);
      if (!outcome.sent) return setError(outcome.text);
      pos.notify("success", outcome.text);
      onOpenChange(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Send the receipt by SMS"
      description={`Bill ${bill.invoiceNo}: the customer gets a link to the receipt.`}
      footer={
        <>
          <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
          <PosButton
            variant="primary"
            type="submit"
            form="pos-sms-receipt"
            disabled={pending}
            aria-busy={pending}
          >
            Send
          </PosButton>
        </>
      }
    >
      <form
        id="pos-sms-receipt"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <PosField id="pos-sms-receipt-phone" label="Mobile number" error={error}>
          <PosInput
            id="pos-sms-receipt-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            autoFocus
            placeholder="01712-345678"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
          />
        </PosField>
      </form>
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function SmsReceiptDialog(props: Parameters<typeof SmsReceiptDialogBody>[0]) {
  return props.open ? <SmsReceiptDialogBody {...props} /> : null;
}
