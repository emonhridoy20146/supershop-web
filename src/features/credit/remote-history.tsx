"use client";

import {
  businessDateOf,
  paisa,
  PAYMENT_INTENT_PROVIDER_LABELS,
  type PaymentIntentDto,
  type StatementLinkSentDto,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { IntentStatus } from "@/features/online-payments/shared-ui";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { defaultSendForm, sendProblems, type SendForm } from "./statement-send-model";

const ONLINE_SHOWN = 20;

/**
 * D-203: staff send the customer their statement link by SMS now (a lost or deleted SMS, or a
 * period of their own). A link for the same period replaces the earlier one.
 */
export function SendStatementForm({
  customerId,
  onClose,
}: {
  customerId: string;
  onClose: () => void;
}) {
  const today = businessDateOf(new Date());
  const [form, setForm] = useState<SendForm>(() => defaultSendForm(today));
  const [problems, setProblems] = useState<ReturnType<typeof sendProblems>>({});
  const send = useMutation({
    mutationFn: () =>
      api.post<StatementLinkSentDto>(`/credit-accounts/${customerId}/statement-link`, form),
    onSuccess: (sent) => {
      toast.success(
        `Statement link sent to ${sent.sms.to} (${sent.sms.status}); it opens until ${formatDate(sent.expiresAt)}`,
      );
      onClose();
    },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const found = sendProblems(form, today);
        setProblems(found);
        if (Object.keys(found).length === 0) send.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Send the statement link</DialogTitle>
        <DialogDescription>
          The customer gets an SMS with a link to their statement, where they can also pay. An
          earlier link for the same period stops working.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="statement-from" label="From" required error={problems.from}>
          <Input
            type="date"
            max={today}
            value={form.from}
            onChange={(event) => setForm((current) => ({ ...current, from: event.target.value }))}
            {...describedBy("statement-from", problems.from)}
          />
        </Field>
        <Field id="statement-to" label="To" required error={problems.to}>
          <Input
            type="date"
            max={today}
            value={form.to}
            onChange={(event) => setForm((current) => ({ ...current, to: event.target.value }))}
            {...describedBy("statement-to", problems.to)}
          />
        </Field>
      </div>
      <FormError message={send.isError ? errorMessage(send.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={send.isPending} aria-busy={send.isPending}>
          {send.isPending ? "Sending…" : "Send SMS"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * CRD-19, CRD-20: the customer's dues paid online — from the statement link, the app or an
 * auto-debit charge — with failures, newest first.
 */
export function AccountOnlinePayments({ customerId }: { customerId: string }) {
  const intents = useQuery({
    queryKey: ["online-payments", "intents", "customer", customerId],
    queryFn: () =>
      api.list<PaymentIntentDto>("/online-payments/intents", {
        query: { customerId, pageSize: ONLINE_SHOWN },
      }),
  });
  if (intents.isPending) return <PageSkeleton rows={2} />;
  if (intents.isError)
    return <ErrorState error={intents.error} onRetry={() => void intents.refetch()} />;
  if (intents.data.data.length === 0)
    return (
      <EmptyState
        icon={CreditCard}
        title="No online payments"
        description="Payments from the statement link, the app and bKash auto-debit show here."
      />
    );
  return (
    <ul className="flex flex-col gap-2" aria-label="Online payments">
      {intents.data.data.map((intent) => (
        <li key={intent.id}>
          <Link
            href={`/payments/online/intents/${intent.id}`}
            className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"
          >
            <span className="flex flex-col">
              <span className="font-medium">
                {PAYMENT_INTENT_PROVIDER_LABELS[intent.provider]} ·{" "}
                <span className="font-mono">{intent.reference}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(intent.createdAt)}
                {intent.failureReason ? ` · ${intent.failureReason}` : ""}
              </span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <Money value={paisa(intent.amountPaisa)} className="font-medium" />
              <IntentStatus status={intent.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
