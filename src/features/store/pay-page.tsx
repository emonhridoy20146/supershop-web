"use client";

import {
  ORDER_ONLINE_PAYMENT_STATUS_LABELS,
  paisa,
  PAYMENT_GATEWAY_LABELS,
  type PaymentGateway,
  type PublicOrderPaymentDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { canRetry, heldText, shouldPoll } from "@/features/orders/online-payment";
import { PublicShell } from "@/features/marketing/public-pages";
import { errorMessage } from "@/features/settings/common";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";

const NOT_FOUND = 404;
const POLL_MS = 2000;
const notFound = (error: unknown) => error instanceof ApiError && error.status === NOT_FOUND;

function Heading({ payment }: { payment: PublicOrderPaymentDto }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">
        {payment.shop} · {payment.branch}
      </p>
      <h1 className="text-xl font-semibold">Order {payment.orderNumber}</h1>
    </div>
  );
}

function GatewayChoice({ payment, token }: { payment: PublicOrderPaymentDto; token: string }) {
  const queryClient = useQueryClient();
  const [gateway, setGateway] = useState<PaymentGateway | null>(payment.gateways[0] ?? null);
  const start = useMutation({
    mutationFn: (chosen: PaymentGateway) =>
      api.post<PublicOrderPaymentDto>(
        `/public/order-payments/${token}/start`,
        { gateway: chosen },
        { branchId: null },
      ),
    onSuccess: (answer) => {
      queryClient.setQueryData(["public-order-payment", token], answer);
      // The gateway's own page takes the payment and sends the shopper back here.
      if (answer.intent?.redirectUrl) window.location.assign(answer.intent.redirectUrl);
    },
    onError: () =>
      void queryClient.invalidateQueries({ queryKey: ["public-order-payment", token] }),
  });
  const failed =
    payment.intent && ["failed", "cancelled", "expired"].includes(payment.intent.status)
      ? payment.intent
      : null;
  if (payment.gateways.length === 0)
    return (
      <Alert tone="warning" title="Online payment is not available right now">
        Please call the shop to pay another way.
      </Alert>
    );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (gateway) start.mutate(gateway);
      }}
    >
      {failed ? (
        <Alert tone="destructive" title="The last try did not go through">
          {failed.failureReason ?? "Nothing was taken. You can try again."}
        </Alert>
      ) : null}
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Pay with</legend>
        {payment.gateways.map((entry) => (
          <label
            key={entry}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border p-3",
              "has-[:checked]:border-primary has-[:checked]:bg-primary/5",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
            )}
          >
            <input
              type="radio"
              name="gateway"
              value={entry}
              checked={gateway === entry}
              onChange={() => setGateway(entry)}
              className="accent-primary"
            />
            <span className="font-medium">
              {entry === "sslcommerz" ? "Card or bank" : PAYMENT_GATEWAY_LABELS[entry]}
            </span>
          </label>
        ))}
      </fieldset>
      <FormError message={start.isError ? errorMessage(start.error) : null} />
      <Button type="submit" size="lg" disabled={!gateway || start.isPending}>
        <CreditCard aria-hidden />
        {start.isPending ? "Opening…" : "Pay "}
        {start.isPending ? null : <Money value={paisa(payment.amountPaisa - payment.paidPaisa)} />}
      </Button>
    </form>
  );
}

/** Still to pay, the deadline, and either the gateway's answer on its way or the choice. */
function AwaitingView({
  payment,
  token,
  polling,
  onCheck,
}: {
  payment: PublicOrderPaymentDto;
  token: string;
  polling: boolean;
  onCheck: () => void;
}) {
  const waiting =
    payment.intent !== null &&
    (payment.intent.status === "created" || payment.intent.status === "pending");
  return (
    <>
      <div className="flex flex-col gap-1 rounded-lg border bg-muted/40 p-4">
        <span className="text-sm text-muted-foreground">To pay</span>
        <Money
          value={paisa(payment.amountPaisa - payment.paidPaisa)}
          className="text-3xl font-semibold"
        />
        {payment.payBy ? (
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Clock className="size-4" aria-hidden />
            Pay by {formatDateTime(payment.payBy)}, or the order is cancelled.
          </span>
        ) : null}
      </div>
      {waiting ? (
        <div className="flex flex-col gap-3" aria-live="polite">
          <p className="text-sm">
            {polling
              ? "Checking your payment with the gateway…"
              : "We have not heard from the gateway yet. If you paid, it shows here soon."}
          </p>
          <div className="flex flex-wrap gap-2">
            {polling ? null : (
              <Button variant="outline" onClick={onCheck}>
                Check again
              </Button>
            )}
            {payment.intent?.redirectUrl ? (
              <Button variant="outline" asChild>
                <a href={payment.intent.redirectUrl}>Go back to the payment page</a>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {!waiting && canRetry(payment) ? <GatewayChoice payment={payment} token={token} /> : null}
    </>
  );
}

const CLOSED_TEXT: Readonly<Record<"expired" | "cancelled", string>> = {
  expired: "The order was not paid in time and was cancelled. Nothing was taken.",
  cancelled: "This order was cancelled. Anything paid is sent back the same way.",
};

/** How many attempts a failed load gets before the error shows (a 404 gets none). */
const LOAD_RETRIES = 2;

/**
 * ONL-14, PUBLIC (06 §3, D-170): the link a shopper gets to pay an online order. The signed token
 * is the credential. Choose a gateway, pay on its page, come back here and see the result.
 */
export function PayPage({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["public-order-payment", token];
  const request = useQuery({
    queryKey,
    queryFn: () =>
      api.get<PublicOrderPaymentDto>(`/public/order-payments/${token}`, { branchId: null }),
    retry: (count, error) => !notFound(error) && count < LOAD_RETRIES,
    // Back from the gateway, its answer may still be on its way: ask again for a while.
    refetchInterval: (query) =>
      shouldPoll(query.state.data, query.state.dataUpdateCount) ? POLL_MS : false,
  });
  if (request.isPending)
    return (
      <PublicShell>
        <PageSkeleton rows={4} />
      </PublicShell>
    );
  if (request.isError)
    return (
      <PublicShell>
        {notFound(request.error) ? (
          <EmptyState
            icon={CreditCard}
            as="h1"
            title="This payment link does not open"
            description="It may have been typed wrongly. Open the link from the SMS again, or call the shop."
          />
        ) : (
          <ErrorState error={request.error} onRetry={() => void request.refetch()} />
        )}
      </PublicShell>
    );
  const payment = request.data;
  const polls = queryClient.getQueryState(queryKey)?.dataUpdateCount ?? 0;
  let body: ReactNode;
  if (payment.status === "paid")
    body = (
      <EmptyState
        icon={CheckCircle2}
        title="Thank you, your payment is received"
        description="The shop is getting your order ready. We send an SMS as it moves."
      />
    );
  else if (payment.status === "held")
    body = (
      <EmptyState
        icon={CheckCircle2}
        title="Thank you, the amount is held"
        description={heldText(payment.heldPaisa)}
      />
    );
  else if (payment.status === "awaiting")
    body = (
      <AwaitingView
        payment={payment}
        token={token}
        polling={shouldPoll(payment, polls)}
        onCheck={() => void request.refetch()}
      />
    );
  else
    body = (
      <EmptyState
        icon={XCircle}
        title={ORDER_ONLINE_PAYMENT_STATUS_LABELS[payment.status]}
        description={CLOSED_TEXT[payment.status]}
      />
    );
  return (
    <PublicShell>
      <Heading payment={payment} />
      {body}
    </PublicShell>
  );
}
