"use client";

import {
  FEEDBACK_SOURCE_LABELS,
  FEEDBACK_SOURCES,
  formatBdPhone,
  npsBand,
  uuidv7,
  type CustomerDto,
  type FeedbackDto,
  type FeedbackSummaryDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { MessageSquareHeart, MessageSquarePlus, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf, useAllBranches } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { marketingKeys, useMarketingMutation } from "./api";
import { AnswerFields } from "./answer-fields";
import {
  averageRating,
  bandShares,
  emptyRecordForm,
  NPS_BAND_LABELS,
  NPS_BAND_TONES,
  npsText,
  ratingRows,
  recordBody,
  recordProblem,
  responseRateText,
  type RecordForm,
} from "./feedback-model";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const PICKER_SIZE = 20;
/** A dialog with one message line: the API's field message reads better than the generic one. */
const firstProblem = (failure: unknown) =>
  Object.values(fieldErrorsOf(failure))[0] ?? errorMessage(failure);
const BAND_BAR = {
  promoter: "bg-success",
  passive: "bg-warning",
  detractor: "bg-destructive",
} as const;

const searchCustomers = async (q: string) =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: PICKER_SIZE },
    })
  ).data;

function Bar({ percent, className }: { percent: number; className: string }) {
  return (
    <span className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      {/* A dynamic width is the one allowed inline style (05 §2). */}
      <span
        className={cn("block h-full rounded-full", className)}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

function ScoreBadge({ nps }: { nps: number }) {
  const band = npsBand(nps);
  return (
    <Badge tone={NPS_BAND_TONES[band]} aria-label={`Score ${nps} of 10`}>
      {nps}/10
    </Badge>
  );
}

function StarsText({ rating }: { rating: number }) {
  return (
    <span
      className="inline-flex items-center gap-1 tabular-nums"
      aria-label={`${rating} of 5 stars`}
    >
      <Star aria-hidden className="size-4 fill-current text-warning" />
      {rating}
    </span>
  );
}

/** MKT-10: NPS, the bands, stars and the response rate for the filters chosen. */
function Summary({ query }: { query: { branchId?: string; from?: string; to?: string } }) {
  const summary = useQuery({
    queryKey: [...marketingKeys.all, "feedback", "summary", query],
    queryFn: () => api.get<FeedbackSummaryDto>("/feedback/summary", { query }),
  });
  if (summary.isPending) return <PageSkeleton rows={3} />;
  if (summary.isError)
    return <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />;
  const data = summary.data;
  const average = averageRating(data.ratings);
  return (
    <section aria-labelledby="fb-summary" className="flex flex-col gap-4">
      <h2 id="fb-summary" className="sr-only">
        Summary
      </h2>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1 rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">Net Promoter Score</dt>
          <dd className="text-2xl font-semibold tabular-nums">{npsText(data.nps)}</dd>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">Answers</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {data.responses.toLocaleString("en-US")}
          </dd>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">Average stars</dt>
          <dd className="text-2xl font-semibold tabular-nums">{average ?? "—"}</dd>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">Feedback links</dt>
          <dd className="text-sm">{responseRateText(data)}</dd>
        </div>
      </dl>
      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="fb-bands" className="flex flex-col gap-3 rounded-lg border p-4">
          <h3 id="fb-bands" className="text-sm font-semibold">
            Would recommend us ({data.npsResponses.toLocaleString("en-US")} scores)
          </h3>
          <ul className="flex flex-col gap-3">
            {bandShares(data).map((row) => (
              <li key={row.band} className="flex flex-col gap-1">
                <span className="flex justify-between gap-2 text-sm">
                  <span>{NPS_BAND_LABELS[row.band]}</span>
                  <span className="tabular-nums">
                    {row.count.toLocaleString("en-US")} · {row.percent}%
                  </span>
                </span>
                <Bar percent={row.percent} className={BAND_BAR[row.band]} />
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="fb-stars" className="flex flex-col gap-3 rounded-lg border p-4">
          <h3 id="fb-stars" className="text-sm font-semibold">
            Stars
          </h3>
          <ul className="flex flex-col gap-2">
            {ratingRows(data.ratings).map((row) => (
              <li key={row.stars} className="grid grid-cols-[3rem_1fr_4.5rem] items-center gap-2">
                <StarsText rating={row.stars} />
                <Bar percent={row.percent} className="bg-warning" />
                <span className="text-right text-sm tabular-nums">
                  {row.count.toLocaleString("en-US")}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section
          aria-labelledby="fb-branches"
          className="flex flex-col gap-3 rounded-lg border p-4"
        >
          <h3 id="fb-branches" className="text-sm font-semibold">
            By branch
          </h3>
          {data.byBranch.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scores in this period.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.byBranch.map((row) => (
                <li key={row.branch.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-mono text-muted-foreground">{row.branch.code}</span>{" "}
                    {row.branch.name}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {npsText(row.nps)}{" "}
                    <span className="text-muted-foreground">
                      ({row.npsResponses.toLocaleString("en-US")})
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}

function RecordDialog({ branchId, onClose }: { branchId: string; onClose: () => void }) {
  const mutation = useMarketingMutation<FeedbackDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<RecordForm>(emptyRecordForm);
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = recordProblem(form, id, branchId);
            setProblem(found);
            if (found) return;
            mutation.mutate(
              { path: "/feedback", body: recordBody(form, id, branchId) },
              {
                onSuccess: () => {
                  toast.success("Feedback recorded");
                  onClose();
                },
                onError: (failure) => setProblem(firstProblem(failure)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Record feedback</DialogTitle>
            <DialogDescription>
              What a customer told you at the counter or on the phone, for this branch.
            </DialogDescription>
          </DialogHeader>
          <Field id="fb-customer" label="Customer" hint="Optional: leave empty for a walk-in.">
            <EntityPicker<CustomerDto>
              id="fb-customer"
              value={customer}
              onChange={(picked) => {
                setCustomer(picked);
                setForm((current) => ({ ...current, customerId: picked?.id ?? null }));
              }}
              search={searchCustomers}
              getKey={(entry) => entry.id}
              renderOption={(entry) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{entry.name}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{entry.code}</span>
                    {entry.phone ? ` · ${formatBdPhone(entry.phone)}` : ""}
                  </span>
                </span>
              )}
              renderValue={(entry) => entry.name}
              placeholder="Search customers"
              queryKey={["customers", "feedback-picker"]}
            />
          </Field>
          <AnswerFields
            prefix="fb-staff"
            form={form}
            set={(patch) => setForm((current) => ({ ...current, ...patch }))}
          />
          <FormError message={problem} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Record feedback
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const sourceText = (entry: FeedbackDto) => FEEDBACK_SOURCE_LABELS[entry.source];

/** MKT-10: what customers say — NPS by branch, stars, comments — and feedback typed in by staff. */
export function FeedbackScreen() {
  const { can, activeBranch } = useSession();
  const branches = useAllBranches();
  const [recording, setRecording] = useState(false);
  const screen = useListScreen<FeedbackDto>({
    screen: "marketing.feedback",
    path: "/feedback",
    queryKey: (query) => marketingKeys.list("feedback", query),
    sort: "-createdAt",
    filters: { branchId: "", band: "", source: "", withComment: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const summaryQuery = {
    ...(state.filters.branchId ? { branchId: state.filters.branchId } : {}),
    ...(state.filters.from ? { from: state.filters.from } : {}),
    ...(state.filters.to ? { to: state.filters.to } : {}),
  };
  const columns: ColumnDef<FeedbackDto>[] = [
    {
      id: "createdAt",
      header: "When",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
      meta: { label: "When", sortField: "createdAt", csv: (entry) => entry.createdAt },
    },
    {
      id: "customer",
      header: "Customer",
      cell: ({ row }) =>
        row.original.customer ? (
          <Link href={`/customers/${row.original.customer.id}`} className="hover:underline">
            {row.original.customer.name}
          </Link>
        ) : (
          <span className="text-muted-foreground">Walk-in</span>
        ),
      meta: { label: "Customer", csv: (entry) => entry.customer?.name ?? "" },
    },
    {
      id: "nps",
      header: "Score",
      cell: ({ row }) => (row.original.nps === null ? "—" : <ScoreBadge nps={row.original.nps} />),
      meta: { label: "Score", sortField: "nps", csv: (entry) => entry.nps ?? "" },
    },
    {
      id: "rating",
      header: "Stars",
      cell: ({ row }) =>
        row.original.rating === null ? "—" : <StarsText rating={row.original.rating} />,
      meta: { label: "Stars", sortField: "rating", csv: (entry) => entry.rating ?? "" },
    },
    {
      id: "comment",
      header: "Comment",
      cell: ({ row }) => (
        <span className="line-clamp-3 max-w-md text-sm break-words whitespace-pre-line">
          {row.original.comment ?? "—"}
        </span>
      ),
      meta: { label: "Comment", csv: (entry) => entry.comment ?? "" },
    },
    {
      id: "source",
      header: "From",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5 text-sm">
          <span>{sourceText(row.original)}</span>
          <span className="text-muted-foreground">
            {row.original.branch?.name ?? "Business-wide"}
            {row.original.sale ? ` · ${row.original.sale.number}` : ""}
          </span>
        </span>
      ),
      meta: { label: "From", lowPriority: true, csv: sourceText },
    },
  ];
  const canRecord = can("customer.create") && activeBranch !== null;
  return (
    <>
      <PageHeader
        title="Feedback"
        description="Net Promoter Score and comments from feedback links, receipts and the counter."
        primaryAction={
          canRecord ? (
            <Button onClick={() => setRecording(true)}>
              <MessageSquarePlus aria-hidden />
              Record feedback
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-6">
        <Summary query={summaryQuery} />
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={(entry) => entry.id}
          caption="Feedback"
          exportName="feedback"
          toolbar={
            <FilterBar
              dateRange={{
                from: state.filters.from ?? "",
                to: state.filters.to ?? "",
                onChange: ({ from, to }) => update({ from, to }),
              }}
              filters={[
                {
                  key: "branchId",
                  label: "Branch",
                  value: state.filters.branchId || ANY,
                  options: [
                    { value: ANY, label: "Every branch" },
                    ...(branches.data ?? []).map((branch) => ({
                      value: branch.id,
                      label: branch.name,
                    })),
                  ],
                  onChange: (value) => update({ branchId: fromAny(value) }),
                },
                {
                  key: "band",
                  label: "Score",
                  value: state.filters.band || ANY,
                  options: [
                    { value: ANY, label: "Any score" },
                    ...(["promoter", "passive", "detractor"] as const).map((band) => ({
                      value: band,
                      label: NPS_BAND_LABELS[band],
                    })),
                  ],
                  onChange: (value) => update({ band: fromAny(value) }),
                },
                {
                  key: "source",
                  label: "From",
                  value: state.filters.source || ANY,
                  options: [
                    { value: ANY, label: "Anywhere" },
                    ...FEEDBACK_SOURCES.map((source) => ({
                      value: source,
                      label: FEEDBACK_SOURCE_LABELS[source],
                    })),
                  ],
                  onChange: (value) => update({ source: fromAny(value) }),
                },
                {
                  key: "withComment",
                  label: "Comment",
                  value: state.filters.withComment || ANY,
                  options: [
                    { value: ANY, label: "With or without" },
                    { value: "true", label: "With a comment" },
                    { value: "false", label: "Without a comment" },
                  ],
                  onChange: (value) => update({ withComment: fromAny(value) }),
                },
              ]}
              activeCount={screen.activeCount}
              onClear={screen.clearFilters}
              extra={screen.savedViews}
            />
          }
          renderCard={(entry) => (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{entry.customer?.name ?? "Walk-in"}</span>
                <span className="flex items-center gap-2">
                  {entry.nps === null ? null : <ScoreBadge nps={entry.nps} />}
                  {entry.rating === null ? null : <StarsText rating={entry.rating} />}
                </span>
              </div>
              {entry.comment ? (
                <p className="text-sm break-words whitespace-pre-line">{entry.comment}</p>
              ) : null}
              <span className="text-sm text-muted-foreground">
                {formatDateTime(entry.createdAt)} · {sourceText(entry)}
              </span>
            </div>
          )}
          empty={
            <EmptyState
              icon={MessageSquareHeart}
              title={screen.filtered ? "No feedback matches" : "No feedback yet"}
              description={
                screen.filtered
                  ? "Try other filters or clear them."
                  : "Put {feedback} in a campaign or automation to send customers a link, or record what they tell you."
              }
            />
          }
        />
      </div>
      {recording && activeBranch ? (
        <RecordDialog branchId={activeBranch.id} onClose={() => setRecording(false)} />
      ) : null}
    </>
  );
}
