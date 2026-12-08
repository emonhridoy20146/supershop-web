"use client";

import type { OwnCreditMandateDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, Repeat, XCircle } from "lucide-react";
import Link from "next/link";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PublicShell } from "@/features/marketing/public-pages";
import { api, ApiError } from "@/lib/api";
import { chargeText, resultText } from "./auto-debit-model";
import { POLL_MS } from "./repayment-model";

const NOT_FOUND = 404;
const LOAD_RETRIES = 2;
/** How long the page keeps asking while bKash has not answered (2 s × 60 = 2 minutes). */
const MAX_POLLS = 60;
const notFound = (error: unknown) => error instanceof ApiError && error.status === NOT_FOUND;

const STATUS_ICONS = {
  active: CheckCircle2,
  pending: Clock,
  failed: XCircle,
  cancelled: Repeat,
} as const;

/**
 * CRD-20, PUBLIC (06 §3, D-202): where bKash sends the customer after confirming (or not) an
 * auto-debit agreement. The reference is random; the answer has no name, and the number is masked.
 */
export function AutoDebitResult({ reference }: { reference: string }) {
  const request = useQuery({
    queryKey: ["public-auto-debit", reference],
    queryFn: () =>
      api.get<OwnCreditMandateDto>(`/public/auto-debit/result/${encodeURIComponent(reference)}`, {
        branchId: null,
      }),
    enabled: reference !== "",
    retry: (count, error) => !notFound(error) && count < LOAD_RETRIES,
    refetchInterval: (query) =>
      query.state.data?.status === "pending" && query.state.dataUpdateCount < MAX_POLLS
        ? POLL_MS
        : false,
  });

  if (reference === "" || (request.isError && notFound(request.error)))
    return (
      <PublicShell>
        <EmptyState
          icon={Repeat}
          as="h1"
          title="This auto-debit is not known"
          description="Open your statement link or your account again to see your dues and auto-debit."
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
  const mandate = request.data;
  const words = resultText(mandate);
  return (
    <PublicShell>
      <div aria-live="polite">
        <EmptyState
          icon={STATUS_ICONS[mandate.status]}
          as="h1"
          title={words.title}
          description={words.text}
        />
      </div>
      {mandate.status === "active" ? (
        <dl className="grid gap-2 rounded-lg border p-4 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">bKash account</dt>
            <dd className="font-mono">{mandate.payer ?? "—"}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Last charge</dt>
            <dd>{chargeText(mandate.lastCharge)}</dd>
          </div>
        </dl>
      ) : null}
      {mandate.status === "pending" ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void request.refetch()}>
            Check again
          </Button>
          {mandate.redirectUrl ? (
            <Button asChild variant="outline">
              <a href={mandate.redirectUrl}>Go back to bKash</a>
            </Button>
          ) : null}
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">
        You can stop auto-debit at any time from your statement link or{" "}
        <Link href="/my-account/dues" className="underline">
          your account
        </Link>
        .
      </p>
    </PublicShell>
  );
}
