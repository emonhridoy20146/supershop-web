"use client";

import {
  CREDIT_TRANSFER_CLAIM_STATUSES,
  paisa,
  type CreditTransferClaimDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BadgeCheck, Ban, FileText, Landmark } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  CLAIM_SOURCE_LABELS,
  CLAIM_STATUS_TONES,
  STAFF_CLAIM_STATUS_LABELS,
} from "./repayment-model";

export const TRANSFER_CLAIMS = "/credit/transfer-claims";
const MAX_NOTE = 300;

const claimKeys = {
  all: ["credit", "transfer-claims"] as const,
  one: (id: string) => ["credit", "transfer-claims", id] as const,
};

function StatusBadge({ claim }: { claim: Pick<CreditTransferClaimDto, "status"> }) {
  return (
    <Badge tone={CLAIM_STATUS_TONES[claim.status]}>{STAFF_CLAIM_STATUS_LABELS[claim.status]}</Badge>
  );
}

const columns: ColumnDef<CreditTransferClaimDto>[] = [
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link
          href={`${TRANSFER_CLAIMS}/${row.original.id}`}
          className="font-medium hover:underline"
        >
          {row.original.customer.name}
        </Link>
        <span className="text-xs text-muted-foreground">{row.original.customer.code}</span>
      </span>
    ),
    meta: { label: "Customer", csv: (row) => row.customer.name },
  },
  {
    id: "amount",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} className="font-medium" />,
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (row) => row.amountPaisa,
    },
  },
  {
    id: "bank",
    header: "Bank and reference",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.bankName}</span>
        <span className="font-mono text-xs">{row.original.reference}</span>
      </span>
    ),
    meta: { label: "Bank and reference", csv: (row) => `${row.bankName} ${row.reference}` },
  },
  {
    id: "transferredOn",
    header: "Sent on",
    cell: ({ row }) => formatDate(row.original.transferredOn),
    meta: { label: "Sent on", csv: (row) => row.transferredOn },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge claim={row.original} />,
    meta: { label: "Status", csv: (row) => STAFF_CLAIM_STATUS_LABELS[row.status] },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.name },
  },
  {
    id: "createdAt",
    header: "Received",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: {
      label: "Received",
      lowPriority: true,
      sortField: "createdAt",
      csv: (row) => row.createdAt,
    },
  },
];

/**
 * CRD-19 (D-201): customers' bank transfer claims for their dues. Staff check each against the
 * bank statement: verifying books the customer payment, rejecting records why.
 */
export function TransferClaims() {
  const router = useRouter();
  const screen = useListScreen<CreditTransferClaimDto>({
    screen: "credit.transfer-claims",
    path: "/credit-transfer-claims",
    queryKey: (query) => [...claimKeys.all, query],
    sort: "-createdAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  const table = (
    <DataTable
      {...screen.tableProps}
      columns={columns}
      getRowId={(row) => row.id}
      onOpen={(row) => router.push(`${TRANSFER_CLAIMS}/${row.id}`)}
      caption="Bank transfer claims"
      exportName="credit-transfer-claims"
      toolbar={
        <FilterBar
          filters={[
            {
              key: "status",
              label: "Status",
              value: state.filters.status || "any",
              options: [
                { value: "any", label: "Every status" },
                ...CREDIT_TRANSFER_CLAIM_STATUSES.map((status) => ({
                  value: status,
                  label: STAFF_CLAIM_STATUS_LABELS[status],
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
            <StatusBadge claim={row} />
          </div>
          <Money value={paisa(row.amountPaisa)} className="font-medium" />
          <span className="text-sm text-muted-foreground">
            {row.bankName} · <span className="font-mono">{row.reference}</span> ·{" "}
            {formatDate(row.transferredOn)}
          </span>
        </div>
      )}
      empty={
        <EmptyState
          icon={Landmark}
          title={screen.filtered ? "No claim matches" : "No bank transfer claims"}
          description={
            screen.filtered
              ? "Try another status."
              : "Customers who pay their dues by bank transfer send the reference from their statement link or their account."
          }
        />
      }
    />
  );
  return (
    <>
      <PageHeader
        title="Bank transfer claims"
        description="Customers' transfers for their dues. Check each against the bank statement before verifying it: verifying books the payment."
      />
      {table}
    </>
  );
}

const ACCOUNT_CLAIMS_SHOWN = 20;

/** The credit account page's tab: this customer's bank transfer claims, newest first. */
export function AccountTransferClaims({ customerId }: { customerId: string }) {
  const claims = useQuery({
    queryKey: [...claimKeys.all, "account", customerId],
    queryFn: () =>
      api.list<CreditTransferClaimDto>("/credit-transfer-claims", {
        query: { customerId, pageSize: ACCOUNT_CLAIMS_SHOWN },
      }),
  });
  if (claims.isPending) return <PageSkeleton rows={2} />;
  if (claims.isError)
    return <ErrorState error={claims.error} onRetry={() => void claims.refetch()} />;
  if (claims.data.data.length === 0)
    return (
      <EmptyState
        icon={Landmark}
        title="No bank transfer claims"
        description="Payments made online by bKash, Nagad, card or QR are in the statement as payments."
      />
    );
  return (
    <ul className="flex flex-col gap-2" aria-label="Bank transfer claims">
      {claims.data.data.map((claim) => (
        <li key={claim.id}>
          <Link
            href={`${TRANSFER_CLAIMS}/${claim.id}`}
            className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"
          >
            <span className="flex flex-col">
              <span className="font-medium">
                {claim.bankName} · <span className="font-mono">{claim.reference}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                Sent {formatDate(claim.transferredOn)} · {CLAIM_SOURCE_LABELS[claim.source]}
                {claim.payment ? ` · payment ${claim.payment.number}` : ""}
                {claim.status === "rejected" && claim.decisionNote
                  ? ` · ${claim.decisionNote}`
                  : ""}
              </span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <Money value={paisa(claim.amountPaisa)} className="font-medium" />
              <StatusBadge claim={claim} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

type Decision = "verify" | "reject";

function DecideDialog({
  claim,
  decision,
  onClose,
}: {
  claim: CreditTransferClaimDto;
  decision: Decision;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const decide = useMutation({
    mutationFn: () =>
      api.post<CreditTransferClaimDto>(
        `/credit-transfer-claims/${claim.id}/${decision}`,
        decision === "verify" ? { note: text.trim() || null } : { reason: text.trim() },
      ),
    onSuccess: (answer) => {
      queryClient.setQueryData(claimKeys.one(claim.id), answer);
      void queryClient.invalidateQueries({ queryKey: claimKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["credit"] });
      toast.success(
        decision === "verify"
          ? `Verified. Payment ${answer.payment?.number ?? ""} is booked.`
          : "Rejected. The customer sees it was not found.",
      );
      onClose();
    },
  });
  const verify = decision === "verify";
  return (
    <Dialog open onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const missing = !verify && text.trim() === "" ? "Say why it is rejected" : undefined;
            setProblem(missing);
            if (!missing) decide.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{verify ? "Verify the transfer" : "Reject the claim"}</DialogTitle>
            <DialogDescription>
              {verify ? (
                <>
                  Only when <Money value={paisa(claim.amountPaisa)} /> with reference{" "}
                  <span className="font-mono">{claim.reference}</span> is on the bank statement. It
                  is booked as the customer&apos;s payment, oldest bills first.
                </>
              ) : (
                "The customer sees the claim as not found, with your reason."
              )}
            </DialogDescription>
          </DialogHeader>
          <Field
            id="claim-decision"
            label={verify ? "Note (optional)" : "Reason"}
            required={!verify}
            error={problem}
          >
            <Textarea
              rows={3}
              maxLength={MAX_NOTE}
              value={text}
              onChange={(event) => setText(event.target.value)}
              {...describedBy("claim-decision", problem)}
            />
          </Field>
          <FormError message={decide.isError ? errorMessage(decide.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={verify ? "default" : "destructive"}
              disabled={decide.isPending}
              aria-busy={decide.isPending}
            >
              {verify ? "Verify and book" : "Reject"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One claim: what the customer sent, the receipt, and the decision. */
export function TransferClaimPage({ id }: { id: string }) {
  const { can } = useSession();
  const [deciding, setDeciding] = useState<Decision | null>(null);
  const claim = useQuery({
    queryKey: claimKeys.one(id),
    queryFn: () => api.get<CreditTransferClaimDto>(`/credit-transfer-claims/${id}`),
  });
  const crumbs = [
    { label: "Credit", href: "/credit" },
    { label: "Bank transfer claims", href: TRANSFER_CLAIMS },
  ];
  if (claim.isPending || claim.isError)
    return (
      <>
        <PageHeader title="Bank transfer claim" breadcrumbs={crumbs} />
        {claim.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={claim.error} onRetry={() => void claim.refetch()} />
        )}
      </>
    );
  const data = claim.data;
  const canDecide = data.status === "pending" && can("credit.transfer.verify");
  const rows: [string, React.ReactNode][] = [
    ["Amount", <Money key="amount" value={paisa(data.amountPaisa)} className="font-medium" />],
    ["Sent from", data.bankName],
    [
      "Transaction reference",
      <span key="ref" className="font-mono">
        {data.reference}
      </span>,
    ],
    ["Sent on", formatDate(data.transferredOn)],
    ["Sent through", CLAIM_SOURCE_LABELS[data.source]],
    ["Received", formatDateTime(data.createdAt)],
    ["Branch", data.branch.name],
  ];
  return (
    <>
      <PageHeader
        title={`Transfer from ${data.customer.name}`}
        description={`${data.customer.code} · ${data.bankName} · ${data.reference}`}
        breadcrumbs={[...crumbs, { label: data.reference }]}
        primaryAction={
          canDecide ? (
            <Button onClick={() => setDeciding("verify")}>
              <BadgeCheck aria-hidden />
              Verify
            </Button>
          ) : undefined
        }
        actions={
          canDecide
            ? [
                {
                  label: "Reject",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setDeciding("reject"),
                },
              ]
            : undefined
        }
      />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">What the customer sent</CardTitle>
            <StatusBadge claim={data} />
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {rows.map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {data.note ? <p className="rounded-md bg-muted p-3 text-sm">“{data.note}”</p> : null}
            {data.slip ? (
              <Button asChild variant="outline" className="self-start">
                <a href={data.slip.url} target="_blank" rel="noreferrer">
                  <FileText aria-hidden />
                  Open the receipt
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">No receipt was attached.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Decision</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {data.status === "pending" ? (
              <Alert tone="warning" title="Not checked yet">
                Find this transfer on the bank statement, then verify or reject it.
              </Alert>
            ) : (
              <>
                <span>
                  {STAFF_CLAIM_STATUS_LABELS[data.status]} by {data.decidedBy?.name ?? "—"}
                  {data.decidedAt ? `, ${formatDateTime(data.decidedAt)}` : ""}
                </span>
                {data.decisionNote ? (
                  <span className="text-muted-foreground">{data.decisionNote}</span>
                ) : null}
                {data.payment ? (
                  <span>
                    Booked as payment <span className="font-mono">{data.payment.number}</span>
                  </span>
                ) : null}
              </>
            )}
            <Link href={`/credit/${data.customer.id}`} className="underline">
              Open the credit account
            </Link>
          </CardContent>
        </Card>
      </div>
      {deciding ? (
        <DecideDialog claim={data} decision={deciding} onClose={() => setDeciding(null)} />
      ) : null}
    </>
  );
}
