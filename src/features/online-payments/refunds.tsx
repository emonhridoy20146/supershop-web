"use client";

import {
  formatTakaPlain,
  paisa,
  PAYMENT_GATEWAY_LABELS,
  PAYMENT_GATEWAYS,
  PAYMENT_INTENT_PROVIDER_LABELS,
  PAYMENT_REFUND_REASON_LABELS,
  PAYMENT_REFUND_REASONS,
  PAYMENT_REFUND_STATUS_LABELS,
  PAYMENT_REFUND_STATUSES,
  type PaymentRefundDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDownLeft, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { onlinePaymentKeys, useOnlinePaymentMutation, useRefund } from "./api";
import { DetailList, RefundStatus } from "./shared-ui";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const ROOT = "/payments/online";

/** INT-01 (D-170): money sent back through the gateways, and the ones that failed. */
export function OnlineRefundsList() {
  const router = useRouter();
  const screen = useListScreen<PaymentRefundDto>({
    screen: "online-payments.refunds",
    path: "/online-payments/refunds",
    queryKey: (query) => [...onlinePaymentKeys.refunds, "list", query],
    sort: "-createdAt",
    filters: { provider: "", status: "", reason: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<PaymentRefundDto>[] = [
    {
      id: "reason",
      header: "Refund",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span>{PAYMENT_REFUND_REASON_LABELS[row.original.reason]}</span>
          <span className="text-xs text-muted-foreground">
            {PAYMENT_INTENT_PROVIDER_LABELS[row.original.provider]}
            {row.original.order ? ` · Order ${row.original.order.number}` : ""}
          </span>
        </span>
      ),
      meta: { label: "Refund", csv: (refund) => PAYMENT_REFUND_REASON_LABELS[refund.reason] },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <RefundStatus status={row.original.status} />,
      meta: { label: "Status", csv: (refund) => PAYMENT_REFUND_STATUS_LABELS[refund.status] },
    },
    {
      id: "amount",
      header: "Amount",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: {
        label: "Amount",
        align: "right",
        sortField: "amountPaisa",
        csv: (refund) => formatTakaPlain(paisa(refund.amountPaisa)),
      },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch?.code ?? "—",
      meta: { label: "Branch", lowPriority: true, csv: (refund) => refund.branch?.code ?? "" },
    },
    {
      id: "attempts",
      header: "Tries",
      cell: ({ row }) => row.original.attempts,
      meta: { label: "Tries", align: "right", lowPriority: true, csv: (refund) => refund.attempts },
    },
    {
      id: "lastError",
      header: "Gateway said",
      cell: ({ row }) => (
        <span className="line-clamp-2 text-sm">{row.original.lastError ?? "—"}</span>
      ),
      meta: { label: "Gateway said", lowPriority: true, csv: (refund) => refund.lastError ?? "" },
    },
    {
      id: "createdAt",
      header: "Asked",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
      meta: { label: "Asked", sortField: "createdAt", csv: (refund) => refund.createdAt },
    },
  ];
  return (
    <>
      <PageHeader
        title="Gateway refunds"
        description="Money sent back to customers through bKash, Nagad and card gateways. A failed refund can be tried again."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(refund) => refund.id}
        caption="Gateway refunds"
        exportName="gateway-refunds"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...PAYMENT_REFUND_STATUSES.map((status) => ({
                    value: status,
                    label: PAYMENT_REFUND_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
              {
                key: "provider",
                label: "Gateway",
                value: state.filters.provider || ANY,
                options: [
                  { value: ANY, label: "Any gateway" },
                  ...PAYMENT_GATEWAYS.map((gateway) => ({
                    value: gateway,
                    label: PAYMENT_GATEWAY_LABELS[gateway],
                  })),
                ],
                onChange: (value) => update({ provider: fromAny(value) }),
              },
              {
                key: "reason",
                label: "Why",
                value: state.filters.reason || ANY,
                options: [
                  { value: ANY, label: "Any reason" },
                  ...PAYMENT_REFUND_REASONS.map((reason) => ({
                    value: reason,
                    label: PAYMENT_REFUND_REASON_LABELS[reason],
                  })),
                ],
                onChange: (value) => update({ reason: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(refund) => router.push(`${ROOT}/refunds/${refund.id}`)}
        renderCard={(refund) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-medium">{PAYMENT_REFUND_REASON_LABELS[refund.reason]}</span>
              <RefundStatus status={refund.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {PAYMENT_INTENT_PROVIDER_LABELS[refund.provider]}
                {refund.order ? ` · Order ${refund.order.number}` : ""}
              </span>
              <Money value={paisa(refund.amountPaisa)} />
            </span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(refund.createdAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ArrowDownLeft}
            title={screen.filtered ? "No refunds match" : "No gateway refunds yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Refunds show here when an order paid online is cancelled, billed for less, or its goods come back."
            }
          />
        }
      />
    </>
  );
}

function RefundDetails({ refund }: { refund: PaymentRefundDto }) {
  return (
    <DetailList
      rows={[
        { label: "Amount", value: <Money value={paisa(refund.amountPaisa)} /> },
        { label: "Why", value: PAYMENT_REFUND_REASON_LABELS[refund.reason] },
        ...(refund.note ? [{ label: "Note", value: refund.note }] : []),
        { label: "Through", value: PAYMENT_INTENT_PROVIDER_LABELS[refund.provider] },
        {
          label: "Payment",
          value: (
            <Link href={`${ROOT}/intents/${refund.intentId}`} className="hover:underline">
              Open the payment
            </Link>
          ),
        },
        ...(refund.order
          ? [
              {
                label: "Order",
                value: (
                  <Link href={`/online-orders/${refund.order.id}`} className="hover:underline">
                    {refund.order.number}
                  </Link>
                ),
              },
            ]
          : []),
        ...(refund.saleReturnId
          ? [
              {
                label: "Return",
                value: (
                  <Link href={`/sales/returns/${refund.saleReturnId}`} className="hover:underline">
                    Open the return
                  </Link>
                ),
              },
            ]
          : []),
        { label: "Branch", value: refund.branch?.name ?? "—" },
        {
          label: "Gateway reference",
          value: <span className="font-mono">{refund.providerRef ?? "—"}</span>,
        },
        { label: "Tries", value: refund.attempts },
        { label: "Asked by", value: refund.requestedBy?.name ?? "The system" },
        { label: "Asked", value: formatDateTime(refund.createdAt) },
        {
          label: "Finished",
          value: refund.completedAt ? formatDateTime(refund.completedAt) : "—",
        },
      ]}
    />
  );
}

/** One refund; a failed one is tried again by those who may refund. */
export function OnlineRefundPage({ id }: { id: string }) {
  const { can } = useSession();
  const query = useRefund(id);
  const retry = useOnlinePaymentMutation<PaymentRefundDto>();
  const crumbs = [
    { label: "Online payments", href: ROOT },
    { label: "Refunds", href: `${ROOT}/refunds` },
  ];
  if (!query.data)
    return (
      <>
        <PageHeader title="Refund" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const refund = query.data;
  const canRetry = can("payment_gateway.refund") && refund.status === "failed";
  return (
    <DocumentPage
      title={`Refund of ${PAYMENT_INTENT_PROVIDER_LABELS[refund.provider]} payment`}
      breadcrumbs={[...crumbs, { label: formatDateTime(refund.createdAt) }]}
      status={<RefundStatus status={refund.status} />}
      facts={[
        { label: "Amount", value: <Money value={paisa(refund.amountPaisa)} /> },
        { label: "Why", value: PAYMENT_REFUND_REASON_LABELS[refund.reason] },
        ...(refund.order ? [{ label: "Order", value: refund.order.number }] : []),
      ]}
      primaryAction={
        canRetry ? (
          <Button
            disabled={retry.isPending}
            onClick={() =>
              retry.mutate(
                { path: `/online-payments/refunds/${refund.id}/retry`, body: {} },
                {
                  onSuccess: () => toast.success("Refund sent to the gateway again"),
                  onError: (failure) => toast.error(errorMessage(failure)),
                },
              )
            }
          >
            <RotateCcw aria-hidden />
            Try again
          </Button>
        ) : undefined
      }
      tabs={[
        {
          value: "details",
          label: "Details",
          content: (
            <div className="flex flex-col gap-4">
              {refund.status === "failed" ? (
                <Alert tone="destructive" title="The gateway did not refund this">
                  {refund.lastError ?? "No reason was given."}{" "}
                  {canRetry ? "Check the gateway's status, then try again." : ""}
                </Alert>
              ) : null}
              <RefundDetails refund={refund} />
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "payment_refund", entityId: refund.id }}
    />
  );
}
