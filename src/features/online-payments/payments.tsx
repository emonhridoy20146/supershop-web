"use client";

import {
  formatTakaPlain,
  paisa,
  PAYMENT_CONFIRMATION_LABELS,
  PAYMENT_INTENT_PROVIDER_LABELS,
  PAYMENT_INTENT_PROVIDERS,
  PAYMENT_INTENT_STATUS_LABELS,
  PAYMENT_INTENT_STATUSES,
  PAYMENT_REFUND_REASON_LABELS,
  uuidv7,
  type PaymentIntentDto,
  type PaymentIntentPurpose,
  type PaymentRefundDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDownLeft, CheckCheck, CreditCard, ShieldAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { onlinePaymentKeys, useIntent, useOnlinePaymentMutation } from "./api";
import {
  emptyRefundForm,
  refundableOf,
  refundBlocked,
  refundBody,
  refundProblems,
  type RefundForm,
} from "./model";
import { disputable } from "./dispute-model";
import { DisputesOfIntent, OpenDisputeDialog } from "./disputes";
import { DetailList, IntentStatus, RefundStatus } from "./shared-ui";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const ROOT = "/payments/online";

const PURPOSE_LABELS: Readonly<Record<PaymentIntentPurpose, string>> = {
  pos_sale: "Counter bill",
  online_order: "Online order",
  credit_repayment: "Credit dues",
  order_cod: "Cash on delivery by QR",
};

const UNSETTLED_OPTIONS = [
  { value: ANY, label: "Settled or not" },
  { value: "true", label: "Not yet settled" },
  { value: "false", label: "Settled" },
];

/** What the payment was for, linked where there is something to open. */
function PaidFor({ intent }: { intent: PaymentIntentDto }) {
  if (intent.order)
    return (
      <Link href={`/online-orders/${intent.order.id}`} className="hover:underline">
        Order {intent.order.number}
      </Link>
    );
  if (intent.saleId)
    return (
      <Link href={`/sales/${intent.saleId}`} className="hover:underline">
        {PURPOSE_LABELS[intent.purpose]}
      </Link>
    );
  return <>{PURPOSE_LABELS[intent.purpose]}</>;
}

/**
 * The notification of a failed refund links `/payments/online?refund=<id>`: open that refund.
 */
function useRefundLink() {
  const router = useRouter();
  const refund = useSearchParams().get("refund");
  useEffect(() => {
    if (refund) router.replace(`${ROOT}/refunds/${refund}`);
  }, [refund, router]);
}

/** INT-01, INT-02 (D-170): every payment taken through a gateway or a dynamic Bangla QR. */
export function OnlinePaymentsList() {
  useRefundLink();
  const router = useRouter();
  const screen = useListScreen<PaymentIntentDto>({
    screen: "online-payments",
    path: "/online-payments/intents",
    queryKey: (query) => [...onlinePaymentKeys.intents, "list", query],
    sort: "-createdAt",
    filters: { provider: "", purpose: "", status: "", unsettled: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<PaymentIntentDto>[] = [
    {
      id: "reference",
      header: "Payment",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-mono whitespace-nowrap">{row.original.reference}</span>
          <span className="text-xs text-muted-foreground">
            {PAYMENT_INTENT_PROVIDER_LABELS[row.original.provider]}
          </span>
        </span>
      ),
      meta: { label: "Payment", csv: (intent) => intent.reference },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <IntentStatus status={row.original.status} />,
      meta: { label: "Status", csv: (intent) => PAYMENT_INTENT_STATUS_LABELS[intent.status] },
    },
    {
      id: "for",
      header: "For",
      cell: ({ row }) => <PaidFor intent={row.original} />,
      meta: {
        label: "For",
        csv: (intent) => intent.order?.number ?? PURPOSE_LABELS[intent.purpose],
      },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch?.code ?? "—",
      meta: { label: "Branch", lowPriority: true, csv: (intent) => intent.branch?.code ?? "" },
    },
    {
      id: "amount",
      header: "Amount",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: {
        label: "Amount",
        align: "right",
        sortField: "amountPaisa",
        csv: (intent) => formatTakaPlain(paisa(intent.amountPaisa)),
      },
    },
    {
      id: "refunded",
      header: "Refunded",
      cell: ({ row }) =>
        row.original.refundedPaisa > 0 ? <Money value={paisa(row.original.refundedPaisa)} /> : "—",
      meta: {
        label: "Refunded",
        align: "right",
        lowPriority: true,
        csv: (intent) => formatTakaPlain(paisa(intent.refundedPaisa)),
      },
    },
    {
      id: "transaction",
      header: "Transaction",
      cell: ({ row }) => (
        <span className="font-mono text-xs">{row.original.transactionId ?? "—"}</span>
      ),
      meta: {
        label: "Transaction",
        lowPriority: true,
        csv: (intent) => intent.transactionId ?? "",
      },
    },
    {
      id: "settled",
      header: "Settled",
      cell: ({ row }) => (row.original.settlementId ? "Yes" : "—"),
      meta: {
        label: "Settled",
        lowPriority: true,
        csv: (intent) => (intent.settlementId ? "Yes" : "No"),
      },
    },
    {
      id: "createdAt",
      header: "Started",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
      meta: { label: "Started", sortField: "createdAt", csv: (intent) => intent.createdAt },
    },
    {
      id: "paidAt",
      header: "Paid",
      cell: ({ row }) => (row.original.paidAt ? formatDateTime(row.original.paidAt) : "—"),
      meta: {
        label: "Paid",
        sortField: "paidAt",
        lowPriority: true,
        csv: (intent) => intent.paidAt ?? "",
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Online payments"
        description="Money taken through bKash, Nagad and card gateways for online orders, and dynamic Bangla QR codes at the counters."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(intent) => intent.id}
        caption="Online payments"
        exportName="online-payments"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "provider",
                label: "Through",
                value: state.filters.provider || ANY,
                options: [
                  { value: ANY, label: "Any gateway" },
                  ...PAYMENT_INTENT_PROVIDERS.map((provider) => ({
                    value: provider,
                    label: PAYMENT_INTENT_PROVIDER_LABELS[provider],
                  })),
                ],
                onChange: (value) => update({ provider: fromAny(value) }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...PAYMENT_INTENT_STATUSES.map((status) => ({
                    value: status,
                    label: PAYMENT_INTENT_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
              {
                key: "purpose",
                label: "For",
                value: state.filters.purpose || ANY,
                options: [
                  { value: ANY, label: "Orders and counter bills" },
                  { value: "online_order", label: PURPOSE_LABELS.online_order },
                  { value: "pos_sale", label: PURPOSE_LABELS.pos_sale },
                ],
                onChange: (value) => update({ purpose: fromAny(value) }),
              },
              {
                key: "unsettled",
                label: "Settlement",
                value: state.filters.unsettled || ANY,
                options: UNSETTLED_OPTIONS,
                onChange: (value) => update({ unsettled: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(intent) => router.push(`${ROOT}/intents/${intent.id}`)}
        renderCard={(intent) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-mono">{intent.reference}</span>
              <IntentStatus status={intent.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {PAYMENT_INTENT_PROVIDER_LABELS[intent.provider]} ·{" "}
                {intent.order ? `Order ${intent.order.number}` : PURPOSE_LABELS[intent.purpose]}
              </span>
              <Money value={paisa(intent.amountPaisa)} />
            </span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(intent.createdAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={CreditCard}
            title={screen.filtered ? "No payments match" : "No online payments yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Payments show here once a shopper pays an order online or a counter shows a dynamic QR."
            }
          />
        }
      />
    </>
  );
}

// One payment ------------------------------------------------------------------------------------

/** A dialog with one message line: the API's field message reads better than the generic one. */
const firstProblem = (failure: unknown) =>
  Object.values(fieldErrorsOf(failure))[0] ?? errorMessage(failure);

const REFUND_REASON_MAX = 200;

function RefundDialog({ intent, onClose }: { intent: PaymentIntentDto; onClose: () => void }) {
  const mutation = useOnlinePaymentMutation<PaymentRefundDto>();
  const router = useRouter();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<RefundForm>(() => emptyRefundForm(intent));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<RefundForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = refundProblems(form, intent);
            setProblems(found);
            setFailure(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              { path: `/online-payments/intents/${intent.id}/refunds`, body: refundBody(form, id) },
              {
                onSuccess: (refund) => {
                  toast.success("Refund sent to the gateway");
                  onClose();
                  router.push(`${ROOT}/refunds/${refund.id}`);
                },
                onError: (error) => setFailure(firstProblem(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Refund {intent.reference}</DialogTitle>
            <DialogDescription>
              The money goes back to the customer&apos;s{" "}
              {PAYMENT_INTENT_PROVIDER_LABELS[intent.provider]} account through the gateway. Up to{" "}
              <Money value={refundableOf(intent)} /> is left to refund.
            </DialogDescription>
          </DialogHeader>
          <Field id="op-refund-amount" label="Amount" required error={problems.amount}>
            <MoneyInput
              {...describedBy("op-refund-amount", problems.amount)}
              value={form.amount}
              onChange={(amount) => set({ amount })}
            />
          </Field>
          <Field id="op-refund-reason" label="Reason" required error={problems.reason}>
            <Textarea
              {...describedBy("op-refund-reason", problems.reason)}
              value={form.reason}
              maxLength={REFUND_REASON_MAX}
              rows={2}
              onChange={(event) => set({ reason: event.target.value })}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Refund
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TRANSACTION_ID_MAX = 60;

/**
 * POS-25 (D-170): a supervisor confirms a counter's Bangla QR by hand with the transaction id the
 * customer's app shows, when the acquirer's word did not arrive. The till then takes it.
 */
function ConfirmQrDialog({ intent, onClose }: { intent: PaymentIntentDto; onClose: () => void }) {
  const mutation = useOnlinePaymentMutation<PaymentIntentDto>();
  const [transactionId, setTransactionId] = useState("");
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const problem = missing ? "Enter the transaction ID" : undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const typed = transactionId.trim();
            setMissing(typed === "");
            setFailure(null);
            if (typed === "") return;
            mutation.mutate(
              {
                path: `/online-payments/intents/${intent.id}/confirm`,
                body: { transactionId: typed },
              },
              {
                onSuccess: () => {
                  toast.success("Payment confirmed");
                  onClose();
                },
                onError: (error) => setFailure(firstProblem(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Confirm {intent.reference}</DialogTitle>
            <DialogDescription>
              Only when the customer shows a completed payment of{" "}
              <Money value={paisa(intent.amountPaisa)} /> in their app. The counter then adds it to
              the bill.
            </DialogDescription>
          </DialogHeader>
          <Field id="op-confirm-transaction" label="Transaction ID" required error={problem}>
            <Input
              {...describedBy("op-confirm-transaction", problem)}
              value={transactionId}
              maxLength={TRANSACTION_ID_MAX}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => setTransactionId(event.target.value)}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Confirm payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A counter QR still waiting (or run out) can be confirmed by hand; a waiting one cancelled. */
const confirmableQr = (intent: PaymentIntentDto) =>
  intent.provider === "bangla_qr" && (intent.status === "pending" || intent.status === "expired");

function RefundsOfIntent({ refunds }: { refunds: readonly PaymentRefundDto[] }) {
  if (refunds.length === 0)
    return (
      <EmptyState
        icon={ArrowDownLeft}
        title="Nothing refunded"
        description="Refunds made from this payment, by staff or when its order changed, show here."
      />
    );
  return (
    <ul className="flex flex-col divide-y rounded-lg border" aria-label="Refunds">
      {refunds.map((refund) => (
        <li key={refund.id}>
          <Link
            href={`${ROOT}/refunds/${refund.id}`}
            className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-accent"
          >
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">
                {PAYMENT_REFUND_REASON_LABELS[refund.reason]}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(refund.createdAt)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <RefundStatus status={refund.status} />
              <Money value={paisa(refund.amountPaisa)} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function IntentDetails({ intent }: { intent: PaymentIntentDto }) {
  return (
    <DetailList
      rows={[
        { label: "Reference", value: <span className="font-mono">{intent.reference}</span> },
        { label: "Through", value: PAYMENT_INTENT_PROVIDER_LABELS[intent.provider] },
        { label: "For", value: <PaidFor intent={intent} /> },
        { label: "Branch", value: intent.branch?.name ?? "—" },
        { label: "Amount", value: <Money value={paisa(intent.amountPaisa)} /> },
        // ONL-23 (D-206): a hold, then what was taken from it at packing or its release.
        ...(intent.authorizedPaisa !== null
          ? [
              { label: "Held", value: <Money value={paisa(intent.authorizedPaisa)} /> },
              {
                label: "Held at",
                value: intent.authorizedAt ? formatDateTime(intent.authorizedAt) : "—",
              },
              ...(intent.voidedAt
                ? [{ label: "Hold released", value: formatDateTime(intent.voidedAt) }]
                : []),
            ]
          : []),
        { label: "Used by the bill", value: <Money value={paisa(intent.appliedPaisa)} /> },
        { label: "Refunded", value: <Money value={paisa(intent.refundedPaisa)} /> },
        {
          label: "Transaction id",
          value: <span className="font-mono">{intent.transactionId ?? "—"}</span>,
        },
        {
          label: "Confirmed",
          value: intent.confirmedVia
            ? `${PAYMENT_CONFIRMATION_LABELS[intent.confirmedVia]}${intent.confirmedBy ? ` (${intent.confirmedBy.name})` : ""}`
            : "—",
        },
        ...(intent.failureReason ? [{ label: "Why", value: intent.failureReason }] : []),
        {
          label: "Settlement",
          value: intent.settlementId ? (
            <Link href={`${ROOT}/settlements/${intent.settlementId}`} className="hover:underline">
              Open the settlement
            </Link>
          ) : (
            "Not yet in a gateway settlement"
          ),
        },
        { label: "Started", value: formatDateTime(intent.createdAt) },
        { label: "Good until", value: formatDateTime(intent.expiresAt) },
        { label: "Paid", value: intent.paidAt ? formatDateTime(intent.paidAt) : "—" },
      ]}
    />
  );
}

/** One payment: its details, its refunds, and a refund for those allowed. */
export function OnlinePaymentPage({ id }: { id: string }) {
  const { can } = useSession();
  const query = useIntent(id);
  const [refunding, setRefunding] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [disputing, setDisputing] = useState(false);
  const cancelMutation = useOnlinePaymentMutation<PaymentIntentDto>();
  const crumbs = [{ label: "Online payments", href: ROOT }];
  if (!query.data)
    return (
      <>
        <PageHeader title="Payment" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const intent = query.data;
  const blocked = refundBlocked(intent);
  const canRefund = can("payment_gateway.refund") && blocked === null;
  const canConfirm = confirmableQr(intent) && can("pos.access");
  const canCancel =
    intent.provider === "bangla_qr" && intent.status === "pending" && can("pos.access");
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{intent.reference}</span>}
        breadcrumbs={[...crumbs, { label: intent.reference }]}
        status={<IntentStatus status={intent.status} />}
        facts={[
          { label: "Amount", value: <Money value={paisa(intent.amountPaisa)} /> },
          { label: "Through", value: PAYMENT_INTENT_PROVIDER_LABELS[intent.provider] },
          ...(intent.order ? [{ label: "Order", value: intent.order.number }] : []),
          ...(intent.paidAt ? [{ label: "Paid", value: formatDateTime(intent.paidAt) }] : []),
        ]}
        primaryAction={primaryActionOf(
          canRefund ? () => setRefunding(true) : null,
          canConfirm ? () => setConfirming(true) : null,
        )}
        actions={[
          ...(canCancel
            ? [{ label: "Cancel the QR", onSelect: () => setCancelling(true), destructive: true }]
            : []),
          ...(can("payment_gateway.dispute") && disputable(intent)
            ? [{ label: "Record a dispute", icon: ShieldAlert, onSelect: () => setDisputing(true) }]
            : []),
        ]}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                {can("payment_gateway.refund") && blocked && intent.status !== "pending" ? (
                  <Alert tone="info" title="No refund from here">
                    {blocked}
                  </Alert>
                ) : null}
                <IntentDetails intent={intent} />
              </div>
            ),
          },
          {
            value: "refunds",
            label: `Refunds (${intent.refunds.length})`,
            content: <RefundsOfIntent refunds={intent.refunds} />,
          },
          {
            value: "disputes",
            label: "Disputes",
            content: <DisputesOfIntent intentId={intent.id} />,
          },
        ]}
        timeline={{ entityType: "payment_intent", entityId: intent.id }}
      />
      {refunding ? <RefundDialog intent={intent} onClose={() => setRefunding(false)} /> : null}
      {confirming ? <ConfirmQrDialog intent={intent} onClose={() => setConfirming(false)} /> : null}
      {disputing ? <OpenDisputeDialog intent={intent} onClose={() => setDisputing(false)} /> : null}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${intent.reference}?`}
        description="The customer can no longer pay this QR. Cancel it only if they have not paid."
        confirmLabel="Cancel the QR"
        destructive
        requireReason
        pending={cancelMutation.isPending}
        onConfirm={(reason) =>
          cancelMutation.mutate(
            { path: `/online-payments/intents/${intent.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("QR cancelled");
                setCancelling(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

/** Refund for a paid payment; confirming for a counter QR still waiting for its money. */
function primaryActionOf(onRefund: (() => void) | null, onConfirm: (() => void) | null) {
  if (onRefund)
    return (
      <Button onClick={onRefund}>
        <Undo2 aria-hidden />
        Refund
      </Button>
    );
  if (onConfirm)
    return (
      <Button onClick={onConfirm}>
        <CheckCheck aria-hidden />
        Confirm payment
      </Button>
    );
  return undefined;
}
