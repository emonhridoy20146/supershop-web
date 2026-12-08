"use client";

import {
  eReceiptBody,
  eReceiptOutcome,
  eReceiptProblem,
  type ChannelChoice,
} from "@supershop/pos-ui";
import {
  E_RECEIPT_CHANNEL_LABELS,
  E_RECEIPT_CHANNELS,
  type EReceiptDto,
  type SaleDto,
} from "@supershop/shared";
import { useMutation } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";

/** POS-33 (D-195): the sale's receipt link by WhatsApp, e-mail or SMS, from the back office. */
export function EReceiptDialog({ sale, onClose }: { sale: SaleDto; onClose: () => void }) {
  const [channel, setChannel] = useState<ChannelChoice>("auto");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [days, setDays] = useState("30");
  const [problem, setProblem] = useState<string | null>(null);
  const hasCustomer = sale.customer !== null;
  const send = useMutation({
    mutationFn: () =>
      api.post<EReceiptDto>(`/sales/${sale.id}/e-receipt`, {
        ...eReceiptBody({ channel, phone, email }),
        validDays: Number(days),
      }),
    onSuccess: (result) => {
      const outcome = eReceiptOutcome(result);
      if (!outcome.sent) return setProblem(outcome.text);
      toast.success(outcome.text);
      onClose();
    },
  });
  const server = fieldErrorsOf(send.error);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const found = eReceiptProblem({ channel, phone, email }, hasCustomer);
        setProblem(found);
        if (!found) send.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Send the e-receipt</DialogTitle>
        <DialogDescription>
          {sale.invoiceNo}: the customer gets a link to the receipt by WhatsApp, e-mail or SMS.
          {hasCustomer ? " Leave both empty to use the customer's own number or e-mail." : ""}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="e-receipt-channel" label="Send by">
          <SelectControl
            id="e-receipt-channel"
            value={channel}
            onChange={(value) => setChannel(value as ChannelChoice)}
            placeholder="Send by"
            options={[
              { value: "auto", label: "The shop's usual order" },
              ...E_RECEIPT_CHANNELS.map((name) => ({
                value: name,
                label: E_RECEIPT_CHANNEL_LABELS[name],
              })),
            ]}
          />
        </Field>
        <Field id="e-receipt-days" label="Link opens for">
          <SelectControl
            id="e-receipt-days"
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
      </div>
      <Field id="e-receipt-phone" label="Mobile number" error={server.phone}>
        <Input
          id="e-receipt-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="01712-345678"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field>
      <Field id="e-receipt-email" label="E-mail" error={server.email}>
        <Input
          id="e-receipt-email"
          type="email"
          autoComplete="off"
          placeholder="name@mail.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (send.isError ? errorMessage(send.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={send.isPending} aria-busy={send.isPending}>
          <Send aria-hidden />
          {send.isPending ? "Sending…" : "Send"}
        </Button>
      </DialogFooter>
    </form>
  );
}
