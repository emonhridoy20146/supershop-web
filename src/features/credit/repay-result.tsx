"use client";

import { paisa, type CreditRepaymentAttemptDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import Link from "next/link";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PublicShell } from "@/features/marketing/public-pages";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  attemptStage,
  attemptText,
  POLL_MS,
  REPAY_PROVIDER_LABELS,
  shouldPoll,
} from "./repayment-model";

const NOT_FOUND = 404;
const LOAD_RETRIES = 2;
const notFound = (error: unknown) => error instanceof ApiError && error.status === NOT_FOUND;

const STAGE_ICONS = { waiting: Clock, paid: CheckCircle2, failed: XCircle } as const;

/**
 * CRD-19, PUBLIC (06 §3, D-201): where the customer lands after paying dues at a gateway. The
 * reference is the attempt's random id; the answer has no name or phone. The gateway's word may
 * still be on its way, so the page asks again for a while.
 */
export function RepayResult({ reference }: { reference: string }) {
  const request = useQuery({
    queryKey: ["public-credit-repayment", reference],
    queryFn: () =>
      api.get<CreditRepaymentAttemptDto>(
        `/public/credit-repayments/${encodeURIComponent(reference)}`,
        { branchId: null },
      ),
    enabled: reference !== "",
    retry: (count, error) => !notFound(error) && count < LOAD_RETRIES,
    refetchInterval: (query) =>
      shouldPoll(query.state.data, query.state.dataUpdateCount) ? POLL_MS : false,
  });

  if (reference === "" || (request.isError && notFound(request.error)))
    return (
      <PublicShell>
        <EmptyState
          icon={CreditCard}
          as="h1"
          title="This payment is not known"
          description="Open your statement link or your account again to see your dues and payments."
        />
      </PublicShell>
    );
  if (request.isPending)
    return (
      <PublicShell>
        <PageSkeleton rows={3} />
      </PublicShell>
    );
  if (request.isError)
    return (
      <PublicShell>
        <ErrorState error={request.error} onRetry={() => void request.refetch()} />
      </PublicShell>
    );
  const attempt = request.data;
  const stage = attemptStage(attempt);
  const words = attemptText(attempt);
  return (
    <PublicShell>
      <div aria-live="polite">
        <EmptyState
          icon={STAGE_ICONS[stage]}
          as="h1"
          title={words.title}
          description={words.text}
        />
      </div>
      <dl className="grid gap-2 rounded-lg border p-4 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Paid with</dt>
          <dd>{REPAY_PROVIDER_LABELS[attempt.provider]}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Amount</dt>
          <dd className="tabular-nums">
            <Money value={paisa(attempt.amountPaisa)} />
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Reference</dt>
          <dd className="font-mono">{attempt.reference}</dd>
        </div>
        {attempt.paidAt ? (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Paid at</dt>
            <dd>{formatDateTime(attempt.paidAt)}</dd>
          </div>
        ) : null}
      </dl>
      {stage === "waiting" ? (
        <Button variant="outline" onClick={() => void request.refetch()}>
          Check again
        </Button>
      ) : null}
      {stage === "waiting" && attempt.redirectUrl ? (
        <Button asChild variant="outline">
          <a href={attempt.redirectUrl}>Go back to the payment page</a>
        </Button>
      ) : null}
      <p className="text-sm text-muted-foreground">
        You can close this page, or{" "}
        <Link href="/my-account" className="underline">
          open your account
        </Link>
        .
      </p>
    </PublicShell>
  );
}
