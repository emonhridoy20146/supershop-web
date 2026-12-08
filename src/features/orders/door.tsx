"use client";

import {
  formatBdPhone,
  MASKED_CALL_DIRECTION_LABELS,
  MASKED_CALL_STATUS_LABELS,
  paisa,
  uuidv7,
  type MaskedCallDto,
  type Paisa,
  type PaymentIntentDto,
} from "@supershop/shared";
import { QrSvg } from "@supershop/pos-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Phone, PhoneCall, QrCode } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { ApiError, api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  branchPhoneOf,
  callLength,
  callOpen,
  CALL_POLL_MS,
  doorQrBody,
  doorQrWaiting,
  DOOR_QR_POLL_MS,
  qrAmountProblem,
} from "./door-model";

/** ONL-29 and ONL-30 (D-210): calling the customer through the shop, and the door Bangla QR. */

const UNAVAILABLE = "MASKED_CALL_UNAVAILABLE";

const callKeys = (orderId: string) => ["orders", "calls", orderId] as const;

/** The customer's number: a plain call link, or masked with a call through the shop. */
export function CustomerPhone({
  order,
}: {
  order: { readonly id: string; readonly contactPhone: string; readonly phoneMasked?: boolean };
}) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [callId, setCallId] = useState(() => uuidv7());
  const call = useMutation({
    mutationFn: () =>
      api.post<MaskedCallDto>(`/orders/${encodeURIComponent(order.id)}/calls`, { id: callId }),
    onSuccess: (started) => {
      setCallId(uuidv7());
      void queryClient.invalidateQueries({ queryKey: callKeys(order.id) });
      toast.success(
        started.virtualNumber
          ? `Your phone rings first, then the customer's. Both show ${formatBdPhone(started.virtualNumber)}.`
          : "Your phone rings first, then the customer's.",
      );
    },
    onError: () => setCallId(uuidv7()),
  });
  if (!order.phoneMasked)
    return (
      <a
        href={`tel:${order.contactPhone}`}
        className="inline-flex items-center gap-2 text-primary hover:underline"
      >
        <Phone className="size-4" aria-hidden />
        {formatBdPhone(order.contactPhone)}
      </a>
    );
  const canCall = can("order.deliver") || can("order.pick") || can("order.manage");
  const branchPhone =
    call.error instanceof ApiError && call.error.rule === UNAVAILABLE
      ? branchPhoneOf(call.error.details)
      : null;
  return (
    <span className="inline-flex flex-col gap-2">
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="font-mono" aria-label="Customer's number, hidden">
          {order.contactPhone}
        </span>
        {canCall ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={call.isPending}
            aria-busy={call.isPending}
            onClick={() => call.mutate()}
          >
            <PhoneCall aria-hidden />
            Call the customer
          </Button>
        ) : null}
      </span>
      {call.isError ? (
        <Alert tone="warning" title="The call did not go through">
          {errorMessage(call.error)}
          {branchPhone ? (
            <>
              {" "}
              <a href={`tel:${branchPhone}`} className="font-medium underline">
                Call the branch on {formatBdPhone(branchPhone)}
              </a>
            </>
          ) : null}
        </Alert>
      ) : null}
    </span>
  );
}

/** The order's calls through the shop: who called whom, how it ended, how long. */
export function OrderCalls({ orderId }: { orderId: string }) {
  const calls = useQuery({
    queryKey: callKeys(orderId),
    queryFn: () => api.get<MaskedCallDto[]>(`/orders/${encodeURIComponent(orderId)}/calls`),
    refetchInterval: (query) =>
      query.state.data?.some((entry) => callOpen(entry.status)) ? CALL_POLL_MS : false,
  });
  if (calls.isSuccess && calls.data.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Calls through the shop</CardTitle>
        <CardDescription>
          Neither side sees the other&apos;s number; only the call&apos;s facts are kept.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {calls.isPending ? (
          <div className="border-t p-6">
            <Skeleton className="h-10 w-full" />
          </div>
        ) : null}
        {calls.isError ? (
          <div className="border-t p-4">
            <Alert tone="destructive" title="Could not load the calls">
              {errorMessage(calls.error)}
            </Alert>
          </div>
        ) : null}
        {calls.isSuccess ? (
          <ul className="divide-y border-t" aria-label="Calls">
            {calls.data.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-3 text-sm"
              >
                <span className="flex flex-col">
                  <span>
                    {MASKED_CALL_DIRECTION_LABELS[entry.direction]}
                    {entry.caller ? ` · ${entry.caller.name}` : ""}
                  </span>
                  <span className="text-muted-foreground">
                    {formatDateTime(entry.requestedAt)}
                    {entry.failureReason ? ` · ${entry.failureReason}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums">{callLength(entry.durationSeconds)}</span>
                  <Badge tone={callOpen(entry.status) ? "info" : "neutral"}>
                    {MASKED_CALL_STATUS_LABELS[entry.status]}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * The rider shows a Bangla QR for all or part of the cash on delivery. Once paid (the acquirer
 * says so, or the rider types the transaction id from the customer's app) `onPaid` gives the
 * intent and its amount to the deliver form, which then asks only for the rest in cash.
 */
export function DoorQrPanel({
  orderId,
  due,
  onPaid,
}: {
  orderId: string;
  due: number;
  onPaid: (intent: { id: string; amountPaisa: number }) => void;
}) {
  const path = `/orders/${encodeURIComponent(orderId)}/door-qr`;
  const [qrId, setQrId] = useState(() => uuidv7());
  const [amount, setAmount] = useState<Paisa | null>(paisa(due));
  const [tried, setTried] = useState(false);
  const [intentId, setIntentId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [transactionId, setTransactionId] = useState("");
  const create = useMutation({
    mutationFn: (value: number) => api.post<PaymentIntentDto>(path, doorQrBody(qrId, value, due)),
    onSuccess: (intent) => setIntentId(intent.id),
  });
  const intent = useQuery({
    queryKey: ["orders", "door-qr", orderId, intentId],
    queryFn: () => api.get<PaymentIntentDto>(`${path}/${encodeURIComponent(intentId ?? "")}`),
    enabled: intentId !== null,
    refetchInterval: (query) => (doorQrWaiting(query.state.data?.status) ? DOOR_QR_POLL_MS : false),
  });
  const confirm = useMutation({
    mutationFn: () =>
      api.post<PaymentIntentDto>(`${path}/${encodeURIComponent(intentId ?? "")}/confirm`, {
        transactionId: transactionId.trim(),
      }),
    onSuccess: () => void intent.refetch(),
  });
  const shown = intent.data ?? create.data;
  const paid = shown?.status === "paid";
  const problem = qrAmountProblem(amount, due);
  if (paid && shown)
    return (
      <Alert tone="success" title="Paid by Bangla QR">
        <span className="flex flex-wrap items-center gap-2">
          <CheckCircle2 className="size-4" aria-hidden />
          <Money value={paisa(shown.amountPaisa)} /> paid
          {shown.transactionId ? ` · ${shown.transactionId}` : ""}.
          <Button
            type="button"
            size="sm"
            onClick={() => onPaid({ id: shown.id, amountPaisa: shown.amountPaisa })}
          >
            Use this payment
          </Button>
        </span>
      </Alert>
    );
  if (!shown)
    return (
      <div className="flex flex-col gap-3 rounded-lg border p-3">
        <Field
          id="door-qr-amount"
          label="Amount by QR"
          hint="All of the cash due, or part of it; the rest is paid in cash."
          error={tried ? problem : undefined}
        >
          <MoneyInput id="door-qr-amount" value={amount} onChange={setAmount} />
        </Field>
        <FormError message={create.isError ? errorMessage(create.error) : null} />
        <Button
          type="button"
          className="self-start"
          disabled={create.isPending}
          aria-busy={create.isPending}
          onClick={() => {
            setTried(true);
            if (problem || amount === null) return;
            create.mutate(amount);
          }}
        >
          <QrCode aria-hidden />
          Show the QR
        </Button>
      </div>
    );
  const transactionError = fieldErrorsOf(confirm.error).transactionId;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <p className="text-sm">
        The customer scans this with their banking or wallet app to pay{" "}
        <Money value={paisa(shown.amountPaisa)} />.
      </p>
      {shown.qrPayload ? (
        <QrSvg
          text={shown.qrPayload}
          label={`Bangla QR code to pay ${shown.reference}`}
          className="w-56 max-w-full self-center rounded-md bg-background p-2"
        />
      ) : null}
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {doorQrWaiting(shown.status) ? "Waiting for the payment…" : `The QR is ${shown.status}.`}
      </p>
      {doorQrWaiting(shown.status) && confirming ? (
        <div className="flex flex-col gap-2">
          <Field
            id="door-qr-transaction"
            label="Transaction id"
            hint="As the customer's app shows it."
            error={transactionError}
          >
            <Input
              id="door-qr-transaction"
              value={transactionId}
              autoCapitalize="characters"
              onChange={(event) => setTransactionId(event.target.value)}
            />
          </Field>
          <FormError
            message={confirm.isError && !transactionError ? errorMessage(confirm.error) : null}
          />
          <Button
            type="button"
            className="self-start"
            disabled={confirm.isPending || transactionId.trim() === ""}
            aria-busy={confirm.isPending}
            onClick={() => confirm.mutate()}
          >
            Confirm payment
          </Button>
        </div>
      ) : null}
      {doorQrWaiting(shown.status) && !confirming ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => setConfirming(true)}
        >
          The customer has paid
        </Button>
      ) : null}
      {doorQrWaiting(shown.status) ? null : (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => {
            setQrId(uuidv7());
            setIntentId(null);
            create.reset();
          }}
        >
          Make a new QR
        </Button>
      )}
    </div>
  );
}
