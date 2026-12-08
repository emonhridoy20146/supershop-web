"use client";

import { paisa, type CreditLimitReviewDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Gauge, ScanSearch } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  daysToPayText,
  LIMIT_ACTION_LABELS,
  LIMIT_ACTION_TONES,
  latestText,
  peakShareText,
  reasonsText,
} from "./limit-review-model";

export const LIMIT_REVIEW = "/credit/limit-review";

function ActionBadge({ review }: { review: Pick<CreditLimitReviewDto, "action"> }) {
  return (
    <Badge tone={LIMIT_ACTION_TONES[review.action]}>{LIMIT_ACTION_LABELS[review.action]}</Badge>
  );
}

const columns: ColumnDef<CreditLimitReviewDto>[] = [
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link href={`/credit/${row.original.customer.id}`} className="font-medium hover:underline">
          {row.original.customer.name}
        </Link>
        <span className="text-xs text-muted-foreground">{row.original.customer.code}</span>
      </span>
    ),
    meta: { label: "Customer", sortField: "customerName", csv: (row) => row.customer.name },
  },
  {
    id: "action",
    header: "Suggestion",
    cell: ({ row }) => <ActionBadge review={row.original} />,
    meta: { label: "Suggestion", csv: (row) => LIMIT_ACTION_LABELS[row.action] },
  },
  {
    id: "limit",
    header: "Limit now",
    cell: ({ row }) => <Money value={paisa(row.original.limitPaisa)} />,
    meta: {
      label: "Limit now",
      align: "right",
      sortField: "limitPaisa",
      csv: (row) => row.limitPaisa,
    },
  },
  {
    id: "suggested",
    header: "Suggested",
    cell: ({ row }) => (
      <Money value={paisa(row.original.suggestedLimitPaisa)} className="font-medium" />
    ),
    meta: { label: "Suggested", align: "right", csv: (row) => row.suggestedLimitPaisa },
  },
  {
    id: "reasons",
    header: "Why",
    cell: ({ row }) => <span className="text-sm">{reasonsText(row.original.reasons)}</span>,
    meta: { label: "Why", csv: (row) => reasonsText(row.reasons) },
  },
  {
    id: "peak",
    header: "Peak use",
    cell: ({ row }) => peakShareText(row.original.facts) ?? "—",
    meta: {
      label: "Peak use",
      align: "right",
      lowPriority: true,
      csv: (row) => row.facts.peakBalancePaisa,
    },
  },
  {
    id: "pays",
    header: "Pays in",
    cell: ({ row }) => daysToPayText(row.original.facts),
    meta: { label: "Pays in", lowPriority: true, csv: (row) => row.facts.avgDaysToPay ?? "" },
  },
  {
    id: "late",
    header: "Latest",
    cell: ({ row }) => latestText(row.original.facts),
    meta: { label: "Latest", lowPriority: true, csv: (row) => row.facts.maxDaysLate },
  },
];

/** CRD-21 (D-198): accounts whose limit should change, with the reasons; a person decides. */
export function CreditLimitReview() {
  const router = useRouter();
  const { me } = useSession();
  const screen = useListScreen<CreditLimitReviewDto>({
    screen: "credit.limit-review",
    path: "/credit-reports/limit-review",
    queryKey: (query) => ["credit", "limit-review", query],
    sort: "customerName",
    filters: { action: "", branchId: "" },
  });
  const { state, update } = screen;
  const first = screen.result.data?.data[0];
  return (
    <>
      <PageHeader
        title="Credit limit review"
        description={
          first
            ? `Suggestions from buying and paying between ${formatDate(first.from)} and ${formatDate(first.to)}. Open an account to apply one; the change keeps its reason in the limit history.`
            : "Suggestions from each account's recent buying and paying. Open an account to apply one; the change keeps its reason in the limit history."
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.customer.id}
        onOpen={(row) => router.push(`/credit/${row.customer.id}`)}
        caption="Credit limit review"
        exportName="credit-limit-review"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "action",
                label: "Suggestion",
                value: state.filters.action || "change",
                options: [
                  { value: "change", label: "Raise or lower" },
                  { value: "raise", label: "Raise" },
                  { value: "lower", label: "Lower" },
                  { value: "keep", label: "Keep" },
                ],
                onChange: (value) => update({ action: value === "change" ? "" : value }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId || "any",
                options: [
                  { value: "any", label: "Every branch" },
                  ...me.branches.map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (value) => update({ branchId: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.customer.name}</span>
              <ActionBadge review={row} />
            </div>
            <span className="text-sm">
              <Money value={paisa(row.limitPaisa)} /> →{" "}
              <Money value={paisa(row.suggestedLimitPaisa)} className="font-medium" />
            </span>
            <span className="text-sm text-muted-foreground">{reasonsText(row.reasons)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ScanSearch}
            title={screen.filtered ? "No account matches" : "Every limit fits"}
            description={
              screen.filtered
                ? "Try another suggestion or branch."
                : "No account's buying and paying calls for a different limit now."
            }
          />
        }
      />
    </>
  );
}

/** The account page's card: this account's suggestion, with a way to apply it. */
export function AccountLimitReview({
  customerId,
  onApply,
}: {
  customerId: string;
  /** Opens the limit change filled in; absent without `credit.limit.update`. */
  onApply?: (review: CreditLimitReviewDto) => void;
}) {
  const review = useQuery({
    queryKey: ["credit", "limit-review", "account", customerId],
    queryFn: () => api.get<CreditLimitReviewDto>(`/credit-accounts/${customerId}/limit-review`),
  });
  if (review.isPending) return <PageSkeleton rows={1} />;
  if (review.isError)
    return <ErrorState error={review.error} onRetry={() => void review.refetch()} />;
  const data = review.data;
  const facts = data.facts;
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            Limit review <ActionBadge review={data} />
          </CardTitle>
          <CardDescription>
            {formatDate(data.from)} to {formatDate(data.to)}: {reasonsText(data.reasons)}.
          </CardDescription>
        </div>
        {onApply && data.action !== "keep" ? (
          <Button variant="outline" onClick={() => onApply(data)}>
            <Gauge aria-hidden />
            Apply <Money value={paisa(data.suggestedLimitPaisa)} />
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Highest balance</dt>
            <dd>
              <Money value={paisa(facts.peakBalancePaisa)} />
              {peakShareText(facts) ? ` (${peakShareText(facts)} of the limit)` : ""}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Busiest month</dt>
            <dd>
              <Money value={paisa(facts.busiestMonthPaisa)} /> · {facts.activeMonths} month
              {facts.activeMonths === 1 ? "" : "s"} with credit
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Pays in</dt>
            <dd>{daysToPayText(facts)}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Latest payment</dt>
            <dd>{latestText(facts)}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
