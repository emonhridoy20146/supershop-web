"use client";

import {
  businessDateOf,
  CREDIT_AGEING_BUCKET_LABELS,
  formatPercentBp,
  paisa,
  subtractPaisa,
  uuidv7,
  type CreditProvisionDto,
  type CreditProvisionPreviewDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BookOpen, ShieldHalf } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";

/** "Post ৳1,200.00 as expense", "Release ৳300.00", or nothing to post. */
export function changeWords(changePaisa: number): {
  kind: "post" | "release" | "none";
  label: string;
} {
  if (changePaisa > 0) return { kind: "post", label: "To add as bad-debt expense" };
  if (changePaisa < 0) return { kind: "release", label: "To release back" };
  return { kind: "none", label: "Nothing to post" };
}

const keys = {
  preview: (asOf: string) => ["credit", "provisions", "preview", asOf] as const,
  list: (query: object) => ["credit", "provisions", "list", query] as const,
};

const columns: ColumnDef<CreditProvisionDto>[] = [
  {
    id: "asOf",
    header: "As of",
    cell: ({ row }) => <span className="whitespace-nowrap">{formatDate(row.original.asOf)}</span>,
    meta: { label: "As of", sortField: "asOf", csv: (entry) => entry.asOf },
  },
  {
    id: "required",
    header: "Provision",
    cell: ({ row }) => <Money value={paisa(row.original.requiredPaisa)} />,
    meta: { label: "Provision", align: "right", csv: (entry) => entry.requiredPaisa },
  },
  {
    id: "change",
    header: "Change posted",
    cell: ({ row }) => <Money value={paisa(row.original.changePaisa)} />,
    meta: { label: "Change posted", align: "right", csv: (entry) => entry.changePaisa },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => <span className="line-clamp-2 max-w-sm text-sm">{row.original.reason}</span>,
    meta: { label: "Reason", lowPriority: true, csv: (entry) => entry.reason },
  },
  {
    id: "by",
    header: "Posted",
    cell: ({ row }) => (
      <span className="text-sm whitespace-nowrap">
        {formatDateTime(row.original.createdAt)}
        {row.original.createdBy ? ` · ${row.original.createdBy.name}` : ""}
      </span>
    ),
    meta: { label: "Posted", lowPriority: true, csv: (entry) => entry.createdAt },
  },
  {
    id: "journal",
    header: "Journal",
    cell: ({ row }) => (
      <Link
        href={`/accounting/journals/${row.original.journalEntryId}`}
        className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        <BookOpen className="size-4" aria-hidden />
        Entry
      </Link>
    ),
    meta: { label: "Journal", csv: (entry) => entry.journalEntryId },
  },
];

/** CRD-22: the provision for doubtful debts by ageing bucket and branch, posted to the books. */
export function CreditProvisions() {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const today = businessDateOf(new Date());
  const [asOf, setAsOf] = useState(today);
  const [confirming, setConfirming] = useState(false);
  const [id, setId] = useState(() => uuidv7());
  const preview = useQuery({
    queryKey: keys.preview(asOf),
    queryFn: () =>
      api.get<CreditProvisionPreviewDto>("/credit-provisions/preview", { query: { asOf } }),
  });
  const screen = useListScreen<CreditProvisionDto>({
    screen: "credit.provisions",
    path: "/credit-provisions",
    queryKey: (query) => keys.list(query),
    sort: "-asOf",
  });
  const post = useMutation({
    mutationFn: (reason: string) =>
      api.post<CreditProvisionDto>("/credit-provisions", { id, asOf, reason }),
    onSuccess: () =>
      Promise.all(
        [["credit"], ["accounts"], ["reports"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
  const data = preview.data;
  const change = changeWords(data?.changePaisa ?? 0);
  const mayPost = can("credit.write_off");
  const amount = data
    ? data.changePaisa < 0
      ? subtractPaisa(paisa(0), paisa(data.changePaisa))
      : paisa(data.changePaisa)
    : paisa(0);

  return (
    <>
      <PageHeader
        title="Doubtful-debt provision"
        description="An allowance for credit that may not be collected, by how old the bills are. It reduces the receivables in the books without touching what customers owe; a write-off is separate."
        primaryAction={
          mayPost && data && change.kind !== "none" ? (
            <Button onClick={() => setConfirming(true)}>
              <ShieldHalf aria-hidden />
              {change.kind === "release" ? "Release provision" : "Post the provision"}
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="provision-as-of">As of</Label>
            <Input
              id="provision-as-of"
              type="date"
              value={asOf}
              max={today}
              onChange={(event) => setAsOf(event.target.value || today)}
              className="w-44"
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Usually the last day of a month, posted soon after. Rates are set in Settings →
            Operating rules.
          </p>
        </div>
        {preview.isPending ? (
          <PageSkeleton />
        ) : preview.isError || !data ? (
          <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
        ) : (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
              {[
                ["Provision needed", data.requiredPaisa],
                ["Held in the books now", data.currentPaisa],
              ].map(([label, value]) => (
                <Card key={String(label)}>
                  <CardContent className="flex flex-col gap-1 p-4">
                    <span className="text-sm text-muted-foreground">{label}</span>
                    <Money value={paisa(Number(value))} className="text-2xl font-semibold" />
                  </CardContent>
                </Card>
              ))}
              <Card className={change.kind === "none" ? undefined : "border-primary/40"}>
                <CardContent className="flex flex-col gap-1 p-4">
                  <span className="text-sm text-muted-foreground">{change.label}</span>
                  <Money value={amount} className="text-2xl font-semibold" />
                </CardContent>
              </Card>
            </div>
            {change.kind === "none" ? (
              <Alert tone="success" title="Up to date">
                The books already hold the provision these bills need.
              </Alert>
            ) : null}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">By age of the bills</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <caption className="sr-only">Provision by age of the bills</caption>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Age</TableHead>
                          <TableHead className="text-right">Open</TableHead>
                          <TableHead className="text-right">Rate</TableHead>
                          <TableHead className="text-right">Provision</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.buckets.map((bucket) => (
                          <TableRow key={bucket.bucket}>
                            <TableCell>{CREDIT_AGEING_BUCKET_LABELS[bucket.bucket]}</TableCell>
                            <TableCell className="text-right">
                              <Money value={paisa(bucket.outstandingPaisa)} />
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {formatPercentBp(bucket.rateBp)}%
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={paisa(bucket.requiredPaisa)} />
                            </TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="bg-muted/50 font-semibold hover:bg-muted/50">
                          <TableCell colSpan={3}>Total</TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(data.requiredPaisa)} />
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">By branch</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {data.branches.length === 0 ? (
                    <p className="px-6 pb-6 text-sm text-muted-foreground">
                      No branch needs a provision.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <caption className="sr-only">Provision by branch</caption>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead>Branch</TableHead>
                            <TableHead className="text-right">Needed</TableHead>
                            <TableHead className="text-right">Held</TableHead>
                            <TableHead className="text-right">Change</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.branches.map((row) => (
                            <TableRow key={row.branch.id}>
                              <TableCell>
                                {row.branch.code} · {row.branch.name}
                              </TableCell>
                              <TableCell className="text-right">
                                <Money value={paisa(row.requiredPaisa)} />
                              </TableCell>
                              <TableCell className="text-right">
                                <Money value={paisa(row.currentPaisa)} />
                              </TableCell>
                              <TableCell className="text-right">
                                <Money value={paisa(row.changePaisa)} />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
        <section className="flex flex-col gap-3" aria-labelledby="provision-history">
          <h2 id="provision-history" className="text-base font-semibold">
            Postings
          </h2>
          <DataTable
            {...screen.tableProps}
            columns={columns}
            getRowId={(entry) => entry.id}
            caption="Provision postings"
            exportName="credit-provisions"
            renderCard={(entry) => (
              <div className="flex flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{formatDate(entry.asOf)}</span>
                  <Money value={paisa(entry.requiredPaisa)} className="font-medium" />
                </div>
                <span className="text-sm">
                  Change <Money value={paisa(entry.changePaisa)} />
                </span>
                <span className="text-sm text-muted-foreground">{entry.reason}</span>
              </div>
            )}
            empty={
              <EmptyState
                icon={ShieldHalf}
                title="No provision posted yet"
                description="Post one at month end; each posting adjusts the books to what the bills need."
              />
            }
          />
        </section>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={change.kind === "release" ? "Release part of the provision?" : "Post the provision?"}
        description={
          <>
            One journal entry as of {formatDate(asOf)}:{" "}
            {change.kind === "release" ? "release " : "bad-debt expense of "}
            <Money value={amount} />, by branch. Customers&apos; balances do not change.
          </>
        }
        confirmLabel={change.kind === "release" ? "Release" : "Post provision"}
        requireReason
        pending={post.isPending}
        onConfirm={(reason) =>
          post.mutate(reason, {
            onSuccess: () => {
              toast.success("Provision posted");
              setConfirming(false);
              setId(uuidv7());
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          })
        }
      />
    </>
  );
}
