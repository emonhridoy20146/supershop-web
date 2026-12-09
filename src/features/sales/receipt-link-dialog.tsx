"use client";

import { isBdMobile, normalizeBdPhone, type ReceiptLinkDto, type SaleDto } from "@supershop/shared";
import { useMutation } from "@tanstack/react-query";
import { Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";

/** What happened to the receipt SMS, for the dialog once the link is made. */
export function receiptSmsText(sms: ReceiptLinkDto["sms"]): { ok: boolean; text: string } | null {
  if (!sms) return null;
  if (sms.status === "sent" || sms.status === "delivered" || sms.status === "queued")
    return {
      ok: true,
      text:
        sms.channel === "whatsapp" ? "The link was sent by WhatsApp." : "The link was sent by SMS.",
    };
  if (sms.status === "skipped")
    return { ok: false, text: "The SMS was not sent: this month's SMS budget is used up." };
  return { ok: false, text: "The SMS could not be sent. Give the customer the link another way." };
}

/** Why the SMS number cannot be used, or null (an empty number sends no SMS). */
export function smsNumberProblem(phone: string): string | null {
  if (!phone.trim()) return null;
  const normalised = normalizeBdPhone(phone);
  return normalised !== null && isBdMobile(normalised)
    ? null
    : "Enter a Bangladeshi mobile number, such as 01712-345678";
}

/** POS-08: a lapsing receipt link for the customer, shown once, optionally sent by SMS. */
export function ReceiptLinkDialog({ sale, onClose }: { sale: SaleDto; onClose: () => void }) {
  const [days, setDays] = useState("30");
  const [phone, setPhone] = useState("");
  const [tried, setTried] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      api.post<ReceiptLinkDto>(`/sales/${sale.id}/receipt-link`, {
        validDays: Number(days),
        ...(phone.trim() ? { smsTo: phone.trim() } : {}),
      }),
  });
  const phoneProblem = smsNumberProblem(phone);
  const sms = create.data ? receiptSmsText(create.data.sms) : null;
  const url = create.data ? `${window.location.origin}${create.data.path}` : null;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Receipt link for the customer</DialogTitle>
        <DialogDescription>
          Anyone with the link can open this receipt (without the cashier&apos;s name) until it
          lapses. It is shown only once.
        </DialogDescription>
      </DialogHeader>
      {url && create.data ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="receipt-link" className="text-sm font-medium">
            Link
          </label>
          <div className="flex gap-2">
            <Input id="receipt-link" readOnly value={url} className="font-mono text-xs" />
            <Button
              variant="outline"
              size="icon"
              aria-label="Copy the link"
              onClick={() =>
                void navigator.clipboard
                  .writeText(url)
                  .then(() => toast.success("Link copied"))
                  .catch(() => toast.error("Copy failed; select the link and copy it"))
              }
            >
              <Copy aria-hidden />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Opens until {formatDateTime(create.data.expiresAt)}.
          </p>
          {sms ? <Alert tone={sms.ok ? "success" : "warning"} title={sms.text} /> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Field id="receipt-link-days" label="Opens for">
            <SelectControl
              id="receipt-link-days"
              value={days}
              onChange={setDays}
              placeholder="Days"
              options={[
                { value: "7", label: "7 days" },
                { value: "30", label: "30 days" },
                { value: "90", label: "90 days" },
              ]}
            />
          </Field>
          <Field
            id="receipt-link-sms"
            label="Also send by SMS to (optional)"
            hint="The customer's mobile number. It counts towards the month's SMS budget."
            error={tried && phoneProblem ? phoneProblem : undefined}
          >
            <Input
              id="receipt-link-sms"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="01712-345678"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              aria-invalid={tried && phoneProblem ? true : undefined}
            />
          </Field>
        </div>
      )}
      <FormError message={create.error ? errorMessage(create.error) : null} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {url ? "Done" : "Cancel"}
        </Button>
        {url ? null : (
          <Button
            onClick={() => {
              setTried(true);
              if (!phoneProblem) create.mutate();
            }}
            disabled={create.isPending}
            aria-busy={create.isPending}
          >
            <Link2 aria-hidden />
            {phone.trim() ? "Make link and send" : "Make link"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
