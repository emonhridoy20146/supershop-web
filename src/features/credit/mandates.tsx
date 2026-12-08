"use client";

import { CREDIT_MANDATE_STATUSES, type CreditMandateDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Repeat } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  chargeText,
  CREDIT_MANDATE_STATUS_LABELS,
  isLive,
  MANDATE_STATUS_TONES,
  mandateSummary,
} from "./auto-debit-model";

export const AUTO_DEBIT = "/credit/auto-debit";
const MAX_REASON = 300;
const ACCOUNT_MANDATES_SHOWN = 20;

const mandateKeys = { all: ["credit", "mandates"] as const };

function StatusBadge({ mandate }: { mandate: Pick<CreditMandateDto, "status"> }) {
  return (
    <Badge tone={MANDATE_STATUS_TONES[mandate.status]}>
      {CREDIT_MANDATE_STATUS_LABELS[mandate.status]}
    </Badge>
  );
}

const columns: ColumnDef<CreditMandateDto>[] = [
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
    meta: { label: "Customer", csv: (row) => row.customer.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge mandate={row.original} />,
    meta: { label: "Status", csv: (row) => CREDIT_MANDATE_STATUS_LABELS[row.status] },
  },
  {
    id: "terms",
    header: "Terms",
    cell: ({ row }) => mandateSummary(row.original),
    meta: { label: "Terms", csv: (row) => mandateSummary(row) },
  },
  {
    id: "lastCharge",
    header: "Last charge",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{chargeText(row.original.lastCharge)}</span>
        {row.original.failureReason ? (
          <span className="text-xs text-destructive-strong">{row.original.failureReason}</span>
        ) : null}
      </span>
    ),
    meta: { label: "Last charge", csv: (row) => chargeText(row.lastCharge) },
  },
  {
    id: "payer",
    header: "bKash account",
    cell: ({ row }) => <span className="font-mono">{row.original.payer ?? "—"}</span>,
    meta: { label: "bKash account", lowPriority: true, csv: (row) => row.payer ?? "" },
  },
  {
    id: "createdAt",
    header: "Set up",
    cell: ({ row }) => formatDate(row.original.createdAt),
    meta: {
      label: "Set up",
      lowPriority: true,
      sortField: "createdAt",
      csv: (row) => row.createdAt,
    },
  },
];

/**
 * CRD-20 (D-202): customers' bKash auto-debit agreements, their last charge and why one failed.
 * Staff with `credit.account.manage` can cancel one, with a reason.
 */
export function CreditMandates() {
  const router = useRouter();
  const screen = useListScreen<CreditMandateDto>({
    screen: "credit.mandates",
    path: "/credit-mandates",
    queryKey: (query) => [...mandateKeys.all, query],
    sort: "-createdAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="bKash auto-debit"
        description="Agreements customers set up to pay their dues each month from bKash, up to the cap they chose. Open an account to cancel one."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(`/credit/${row.customer.id}?tab=auto-debit`)}
        caption="bKash auto-debit agreements"
        exportName="credit-auto-debit"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Every status" },
                  ...CREDIT_MANDATE_STATUSES.map((status) => ({
                    value: status,
                    label: CREDIT_MANDATE_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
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
              <StatusBadge mandate={row} />
            </div>
            <span className="text-sm">{mandateSummary(row)}</span>
            <span className="text-sm text-muted-foreground">{chargeText(row.lastCharge)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Repeat}
            title={screen.filtered ? "No agreement matches" : "No auto-debit agreements"}
            description={
              screen.filtered
                ? "Try another status."
                : "Credit customers set them up from their statement link or their account."
            }
          />
        }
      />
    </>
  );
}

function CancelDialog({ mandate, onClose }: { mandate: CreditMandateDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const cancel = useMutation({
    mutationFn: () =>
      api.post<CreditMandateDto>(`/credit-mandates/${mandate.id}/cancel`, {
        reason: reason.trim(),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: mandateKeys.all });
      toast.success("Auto-debit cancelled, at bKash too");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const missing = reason.trim() === "" ? "Say why it is cancelled" : undefined;
            setProblem(missing);
            if (!missing) cancel.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>Cancel auto-debit</DialogTitle>
            <DialogDescription>
              {mandate.customer.name}: {mandateSummary(mandate)}. Nothing more is charged; the
              agreement is cancelled at bKash and the customer sees it is off.
            </DialogDescription>
          </DialogHeader>
          <Field id="mandate-cancel-reason" label="Reason" required error={problem}>
            <Textarea
              rows={3}
              maxLength={MAX_REASON}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              {...describedBy("mandate-cancel-reason", problem)}
            />
          </Field>
          <FormError message={cancel.isError ? errorMessage(cancel.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Keep it
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={cancel.isPending}
              aria-busy={cancel.isPending}
            >
              Cancel auto-debit
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The credit account page's tab: this customer's agreements, newest first. */
export function AccountMandates({ customerId }: { customerId: string }) {
  const { can } = useSession();
  const [cancelling, setCancelling] = useState<CreditMandateDto | null>(null);
  const mandates = useQuery({
    queryKey: [...mandateKeys.all, "account", customerId],
    queryFn: () =>
      api.list<CreditMandateDto>("/credit-mandates", {
        query: { customerId, pageSize: ACCOUNT_MANDATES_SHOWN },
      }),
  });
  if (mandates.isPending) return <PageSkeleton rows={2} />;
  if (mandates.isError)
    return <ErrorState error={mandates.error} onRetry={() => void mandates.refetch()} />;
  if (mandates.data.data.length === 0)
    return (
      <EmptyState
        icon={Repeat}
        title="No bKash auto-debit"
        description="The customer can set it up from their statement link or their account."
      />
    );
  return (
    <>
      <ul className="flex flex-col gap-2" aria-label="Auto-debit agreements">
        {mandates.data.data.map((mandate) => (
          <li key={mandate.id} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex flex-wrap items-center gap-2">
                <StatusBadge mandate={mandate} />
                <span className="font-medium">{mandateSummary(mandate)}</span>
              </span>
              {isLive(mandate) && can("credit.account.manage") ? (
                <Button variant="outline" size="sm" onClick={() => setCancelling(mandate)}>
                  <Ban aria-hidden />
                  Cancel
                </Button>
              ) : null}
            </div>
            <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">bKash account</dt>
                <dd className="font-mono">{mandate.payer ?? "—"}</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">Last charge</dt>
                <dd>{chargeText(mandate.lastCharge)}</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">Set up</dt>
                <dd>{formatDateTime(mandate.createdAt)}</dd>
              </div>
              {mandate.cancelledAt ? (
                <div className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">Cancelled</dt>
                  <dd>
                    {formatDateTime(mandate.cancelledAt)}
                    {mandate.cancelledBy ? ` by ${mandate.cancelledBy.name}` : " by the customer"}
                  </dd>
                </div>
              ) : null}
            </dl>
            {mandate.cancelReason ? (
              <p className="text-muted-foreground">Reason: {mandate.cancelReason}</p>
            ) : null}
            {mandate.failureReason ? (
              <p className="text-destructive-strong">{mandate.failureReason}</p>
            ) : null}
          </li>
        ))}
      </ul>
      {cancelling ? (
        <CancelDialog mandate={cancelling} onClose={() => setCancelling(null)} />
      ) : null}
    </>
  );
}
