"use client";

import {
  ASN_STATUSES,
  formatQty,
  milliQty,
  paisa,
  uuidv7,
  type AsnDto,
  type ConsignmentSettlementDto,
  type CreateAsnBody,
  type MilliQty,
  type Paisa,
  type PortalPurchaseOrderDto,
  type PortalPurchaseOrderListItemDto,
  type SupplierDocumentDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileBadge2, FileUp, PackageOpen, Pencil, Plus, Send, Truck, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { DocumentForm, DocumentRow, ProposalList } from "@/features/procurement/collaboration";
import {
  answerBody,
  ASN_STATUS,
  asnLines,
  openMilli,
  portalAllowsFraction,
  proposalRows,
  SUPPLIER_RESPONSE_LABELS,
  type AnswerDraft,
  type AsnLineDraft,
  type OrderLineRef,
} from "@/features/procurement/collaboration-model";
import { ConsignmentLines, settlementPeriod } from "@/features/procurement/consignment";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { NO_BRANCH, portalKeys, usePortalDocument, usePortalList } from "./api";
import { PortalList, Title } from "./pages";

const STATUS_TONE: Readonly<Record<AsnDto["status"], "info" | "success" | "neutral">> = {
  submitted: "info",
  received: "success",
  cancelled: "neutral",
};

/** The portal order's lines with the ids the API answers and notices refer to. */
export function portalLineRefs(order: PortalPurchaseOrderDto): OrderLineRef[] {
  return order.lines.map((line, index) => ({
    itemId: order.lineIds?.[index] ?? "",
    lineNo: line.lineNo,
    name: line.variant.productName,
    unitCode: line.variant.unitCode,
    qtyMilli: line.qtyMilli,
    receivedMilli: line.receivedMilli,
    costPaisa: line.costPaisa,
  }));
}

function usePortalMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body?: unknown }) =>
      api.post<T>(`/supplier-portal${input.path}`, input.body, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
}

// ---------------------------------------------------------------------------------------------
// SRM-08: answering an order

/** The supplier's answer to an open order, and the buttons to give or change it. */
export function PortalOrderAnswer({ order }: { order: PortalPurchaseOrderDto }) {
  const mutation = usePortalMutation<PortalPurchaseOrderDto>();
  const [dialog, setDialog] = useState<"confirm" | "decline" | "propose" | null>(null);
  const lines = portalLineRefs(order);
  const answer = order.supplierResponse ?? null;
  const canAnswer = order.status === "approved";
  const canSend = order.status === "approved" || order.status === "partial";
  if (!canAnswer && !canSend && !answer) return null;
  const send = (draft: AnswerDraft, done: () => void) => {
    const result = answerBody(draft, lines);
    if ("problem" in result) return toast.error(result.problem);
    mutation.mutate(
      { path: `/purchase-orders/${order.id}/respond`, body: result.body },
      {
        onSuccess: () => {
          toast.success(
            draft.response === "confirmed"
              ? "Order confirmed"
              : draft.response === "declined"
                ? "Order declined"
                : "Changes sent to the shop",
          );
          done();
        },
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  };
  return (
    <section aria-labelledby="order-answer" className="flex flex-col gap-3">
      <h2 id="order-answer" className="sr-only">
        Your answer
      </h2>
      {answer ? (
        <Alert
          tone={
            answer.response === "confirmed"
              ? "success"
              : answer.response === "declined"
                ? "destructive"
                : "warning"
          }
          title={`You answered: ${SUPPLIER_RESPONSE_LABELS[answer.response]} · ${formatDateTime(answer.respondedAt)}`}
        >
          {answer.note ? <p>“{answer.note}”</p> : null}
          {answer.proposal?.expectedDate ? (
            <p className="mt-1">Proposed delivery: {formatDate(answer.proposal.expectedDate)}</p>
          ) : null}
          <ProposalList lines={proposalRows(lines, answer)} showCost />
          {answer.response === "changes_proposed" ? (
            <p className="mt-2">The shop amends the order if it agrees; until then it stands.</p>
          ) : null}
        </Alert>
      ) : canAnswer ? (
        <Alert tone="info" title="Please answer this order">
          Confirm you will deliver it, propose changes to quantities, prices or the date, or decline
          it.
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canAnswer ? (
          <>
            <Button onClick={() => setDialog("confirm")}>
              <Check aria-hidden />
              {answer?.response === "confirmed" ? "Confirm again" : "Confirm order"}
            </Button>
            <Button variant="outline" onClick={() => setDialog("propose")}>
              <Pencil aria-hidden />
              Propose changes
            </Button>
            <Button variant="outline" onClick={() => setDialog("decline")}>
              <X aria-hidden />
              Decline
            </Button>
          </>
        ) : null}
        {canSend ? (
          <Button variant={canAnswer ? "ghost" : "default"} asChild>
            <Link href={`/supplier/deliveries/new?order=${order.id}`}>
              <Truck aria-hidden />
              Send a shipping notice
            </Link>
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={dialog === "confirm" || dialog === "decline"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title={
          dialog === "decline" ? `Decline order ${order.number}?` : `Confirm order ${order.number}?`
        }
        description={
          dialog === "decline"
            ? "The shop is told you will not deliver it. Say why."
            : `You will deliver it as ordered${order.expectedDate ? ` by ${formatDate(order.expectedDate)}` : ""}.`
        }
        confirmLabel={dialog === "decline" ? "Decline order" : "Confirm order"}
        destructive={dialog === "decline"}
        requireReason={dialog === "decline"}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          send(
            {
              response: dialog === "decline" ? "declined" : "confirmed",
              note: reason,
              expectedDate: "",
              lines: {},
            },
            () => setDialog(null),
          )
        }
      />
      <Dialog open={dialog === "propose"} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent className="sm:max-w-2xl">
          {dialog === "propose" ? (
            <ProposeForm
              order={order}
              lines={lines}
              pending={mutation.isPending}
              onSend={(draft) => send(draft, () => setDialog(null))}
              onCancel={() => setDialog(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function ProposeForm({
  order,
  lines,
  pending,
  onSend,
  onCancel,
}: {
  order: PortalPurchaseOrderDto;
  lines: readonly OrderLineRef[];
  pending: boolean;
  onSend: (draft: AnswerDraft) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<
    Record<string, { qty: MilliQty | null; cost: Paisa | null }>
  >(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.itemId,
        {
          qty: milliQty(line.qtyMilli),
          cost: line.costPaisa === null ? null : paisa(line.costPaisa),
        },
      ]),
    ),
  );
  const [expectedDate, setExpectedDate] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const draft: AnswerDraft = {
          response: "changes_proposed",
          note,
          expectedDate,
          lines: values,
        };
        const result = answerBody(draft, lines);
        if ("problem" in result) return setProblem(result.problem);
        setProblem(null);
        onSend(draft);
      }}
    >
      <DialogHeader>
        <DialogTitle>Propose changes to {order.number}</DialogTitle>
        <DialogDescription>
          Change only what you cannot supply as ordered. The shop sees your proposal next to the
          order and amends it if it agrees.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y rounded-md border">
        {lines.map((line) => (
          <li key={line.itemId} className="flex flex-wrap items-end gap-2 p-3">
            <span className="min-w-0 flex-1 basis-48 text-sm">
              {line.lineNo}. {line.name}
              <span className="block text-xs text-muted-foreground">
                Ordered {formatQty(milliQty(line.qtyMilli))} {line.unitCode}
                {line.costPaisa === null ? "" : " at "}
                {line.costPaisa === null ? null : <Money value={paisa(line.costPaisa)} />}
              </span>
            </span>
            <div className="w-32">
              <QtyInput
                aria-label={`Quantity you can supply of line ${line.lineNo}`}
                unit={line.unitCode}
                allowsFraction={portalAllowsFraction(line.unitCode, line.qtyMilli)}
                value={values[line.itemId]?.qty ?? null}
                onChange={(qty) =>
                  setValues((all) => ({
                    ...all,
                    [line.itemId]: { qty, cost: all[line.itemId]?.cost ?? null },
                  }))
                }
              />
            </div>
            <div className="w-36">
              <MoneyInput
                aria-label={`Your price for line ${line.lineNo}`}
                value={values[line.itemId]?.cost ?? null}
                onChange={(cost) =>
                  setValues((all) => ({
                    ...all,
                    [line.itemId]: { qty: all[line.itemId]?.qty ?? null, cost },
                  }))
                }
              />
            </div>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="propose-date"
          label="Delivery date you can meet"
          hint={order.expectedDate ? `Ordered for ${formatDate(order.expectedDate)}` : "Optional"}
        >
          <Input
            id="propose-date"
            type="date"
            value={expectedDate}
            onChange={(event) => setExpectedDate(event.target.value)}
          />
        </Field>
        <Field id="propose-note" label="Why" required>
          <Textarea
            id="propose-note"
            value={note}
            maxLength={1000}
            placeholder="e.g. Price rose from the mill this week"
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          <Send aria-hidden />
          Send proposal
        </Button>
      </DialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// SRM-07: shipping notices

export function PortalDeliveries() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const query = usePortalList<AsnDto>("asns", { page, status: status || undefined });
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Title
          title="Shipping notices"
          description="Tell the shop what you are sending before it arrives: quantities, batches and expiry dates."
        />
        <Button asChild>
          <Link href="/supplier/deliveries/new">
            <Plus aria-hidden />
            New shipping notice
          </Link>
        </Button>
      </div>
      <div className="w-full sm:w-60">
        <SelectControl
          id="portal-asn-status"
          ariaLabel="Notice status"
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          placeholder="Every notice"
          noneLabel="Every notice"
          options={ASN_STATUSES.map((value) => ({ value, label: ASN_STATUS[value].label }))}
        />
      </div>
      <PortalList
        caption="Shipping notices"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/deliveries/${row.id}`}
        columns={[
          { header: "Notice", cell: (row) => <span className="font-mono">{row.number}</span> },
          {
            header: "Order",
            cell: (row) => <span className="font-mono">{row.purchaseOrder.number ?? "—"}</span>,
          },
          { header: "To", cell: (row) => row.branch.name },
          {
            header: "Arrives",
            cell: (row) => (row.expectedAt ? formatDateTime(row.expectedAt) : "—"),
          },
          {
            header: "Status",
            cell: (row) => (
              <Badge tone={STATUS_TONE[row.status]}>{ASN_STATUS[row.status].label}</Badge>
            ),
          },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <Badge tone={STATUS_TONE[row.status]}>{ASN_STATUS[row.status].label}</Badge>
            </div>
            <span className="text-sm text-muted-foreground">
              Order {row.purchaseOrder.number ?? "—"} · {row.branch.name}
              {row.expectedAt ? ` · ${formatDateTime(row.expectedAt)}` : ""}
            </span>
          </>
        )}
        empty={{
          icon: Truck,
          title: "No shipping notices",
          description: "Send one from an order when you dispatch it.",
        }}
      />
    </>
  );
}

/** A local date-time input value as the API's instant, or null. */
function instantOf(local: string): string | null {
  if (!local) return null;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function PortalDeliveryNew({ orderId }: { orderId: string | null }) {
  const [chosen, setChosen] = useState(orderId ?? "");
  const toDeliver = usePortalList<PortalPurchaseOrderListItemDto>("purchase-orders", {
    page: 1,
    status: "approved",
  });
  const partly = usePortalList<PortalPurchaseOrderListItemDto>("purchase-orders", {
    page: 1,
    status: "partial",
  });
  const open = {
    isPending: toDeliver.isPending || partly.isPending,
    isSuccess: toDeliver.isSuccess && partly.isSuccess,
  };
  const choices = [...(toDeliver.data?.data ?? []), ...(partly.data?.data ?? [])];
  return (
    <>
      <Title
        title="New shipping notice"
        back={{ href: "/supplier/deliveries", label: "Shipping notices" }}
      />
      {orderId ? null : (
        <div className="w-full sm:w-80">
          <Field id="asn-order" label="Order">
            <SelectControl
              id="asn-order"
              value={chosen}
              onChange={setChosen}
              placeholder={open.isPending ? "Loading orders…" : "Choose an order to deliver"}
              options={choices.map((order) => ({
                value: order.id,
                label: `${order.number} · ${order.branch.name}${order.expectedDate ? ` · by ${formatDate(order.expectedDate)}` : ""}`,
              }))}
            />
          </Field>
        </div>
      )}
      {chosen ? (
        <DeliveryForm key={chosen} orderId={chosen} />
      ) : open.isSuccess && choices.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No orders to deliver"
          description="A shipping notice is sent against an order the shop has approved."
        />
      ) : null}
    </>
  );
}

function DeliveryForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const order = usePortalDocument<PortalPurchaseOrderDto>("purchase-orders", orderId);
  const mutation = usePortalMutation<AsnDto>();
  const [id] = useState(uuidv7);
  const [drafts, setDrafts] = useState<AsnLineDraft[] | null>(null);
  const [expectedAt, setExpectedAt] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<{ message: string; key?: string } | null>(null);
  if (order.isPending) return <PageSkeleton rows={4} />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const lines = portalLineRefs(order.data);
  const rows =
    drafts ??
    lines.map((line) => ({
      key: line.itemId,
      itemId: line.itemId,
      qty: openMilli(line) > 0 ? milliQty(openMilli(line)) : null,
      batchNo: "",
      expiryDate: "",
    }));
  const byItem = new Map(lines.map((line) => [line.itemId, line]));
  const change = (key: string, patch: Partial<AsnLineDraft>) => {
    setProblem(null);
    setDrafts(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const result = asnLines(rows, lines);
        if ("problem" in result) return setProblem({ message: result.problem, key: result.key });
        const body: CreateAsnBody = {
          id,
          purchaseOrderId: orderId,
          expectedAt: instantOf(expectedAt),
          vehicleNo: vehicleNo.trim() || null,
          note: note.trim() || null,
          lines: result.lines,
        };
        mutation.mutate(
          { path: "/asns", body },
          {
            onSuccess: (asn) => {
              toast.success(`Shipping notice ${asn.number} sent`);
              router.push(`/supplier/deliveries/${asn.id}`);
            },
            onError: (failure) => setProblem({ message: errorMessage(failure) }),
          },
        );
      }}
    >
      <p className="text-sm text-muted-foreground">
        Order {order.data.number} to {order.data.branch.name}. Enter what is on the vehicle; split a
        line by batch when it carries more than one.
      </p>
      <Card>
        <CardContent className="p-0">
          <ul className="divide-y" aria-label="Lines to send">
            {rows.map((row, index) => {
              const line = byItem.get(row.itemId);
              if (!line) return null;
              const first = rows.findIndex((entry) => entry.itemId === row.itemId) === index;
              return (
                <li key={row.key} className="flex flex-col gap-2 px-4 py-3 sm:px-6">
                  {first ? (
                    <span className="text-sm">
                      <span className="font-medium">
                        {line.lineNo}. {line.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        Still to deliver {formatQty(milliQty(openMilli(line)))} {line.unitCode}
                      </span>
                    </span>
                  ) : null}
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="w-32">
                      <QtyInput
                        aria-label={`Quantity sent of line ${line.lineNo}${first ? "" : " (another batch)"}`}
                        unit={line.unitCode}
                        allowsFraction={portalAllowsFraction(line.unitCode, line.qtyMilli)}
                        value={row.qty}
                        onChange={(qty) => change(row.key, { qty })}
                      />
                    </div>
                    <Input
                      aria-label={`Batch of line ${line.lineNo}`}
                      placeholder="Batch (optional)"
                      className="w-40"
                      maxLength={40}
                      value={row.batchNo}
                      onChange={(event) => change(row.key, { batchNo: event.target.value })}
                    />
                    <Input
                      aria-label={`Expiry date of line ${line.lineNo}`}
                      type="date"
                      className="w-44"
                      value={row.expiryDate}
                      onChange={(event) => change(row.key, { expiryDate: event.target.value })}
                    />
                    {first ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          const next = [...rows];
                          next.splice(index + 1, 0, {
                            key: uuidv7(),
                            itemId: row.itemId,
                            qty: null,
                            batchNo: "",
                            expiryDate: "",
                          });
                          setDrafts(next);
                        }}
                      >
                        <Plus aria-hidden />
                        Another batch
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setDrafts(rows.filter((entry) => entry.key !== row.key))}
                      >
                        <X aria-hidden />
                        Remove
                      </Button>
                    )}
                  </div>
                  {problem?.key === row.key ? (
                    <p role="alert" className="text-xs font-medium text-destructive-strong">
                      {problem.message}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="asn-expected" label="Arrives" hint="Optional">
          <Input
            id="asn-expected"
            type="datetime-local"
            value={expectedAt}
            onChange={(event) => setExpectedAt(event.target.value)}
          />
        </Field>
        <Field id="asn-vehicle" label="Vehicle number" hint="Optional">
          <Input
            id="asn-vehicle"
            value={vehicleNo}
            maxLength={30}
            onChange={(event) => setVehicleNo(event.target.value)}
          />
        </Field>
        <Field id="asn-note" label="Note" hint="Optional">
          <Input
            id="asn-note"
            value={note}
            maxLength={1000}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={problem && !problem.key ? problem.message : null} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <Send aria-hidden />
          Send notice
        </Button>
      </div>
    </form>
  );
}

export function PortalDeliveryPage({ id }: { id: string }) {
  const asn = usePortalDocument<AsnDto>("asns", id);
  const mutation = usePortalMutation<AsnDto>();
  const [cancelling, setCancelling] = useState(false);
  if (asn.isPending) return <PageSkeleton rows={4} />;
  if (asn.isError) return <ErrorState error={asn.error} onRetry={() => void asn.refetch()} />;
  const data = asn.data;
  return (
    <>
      <Title
        title={`Shipping notice ${data.number}`}
        back={{ href: "/supplier/deliveries", label: "Shipping notices" }}
      />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge tone={STATUS_TONE[data.status]}>{ASN_STATUS[data.status].label}</Badge>
        <span className="text-muted-foreground">
          Order{" "}
          <Link
            href={`/supplier/orders/${data.purchaseOrder.id}`}
            className="font-mono hover:underline"
          >
            {data.purchaseOrder.number ?? "—"}
          </Link>{" "}
          · to {data.branch.name} · sent {formatDateTime(data.submittedAt)}
        </span>
        {data.status === "submitted" && !data.goodsReceipt ? (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={() => setCancelling(true)}
          >
            <X aria-hidden />
            Cancel notice
          </Button>
        ) : null}
      </div>
      {data.expectedAt || data.vehicleNo || data.note ? (
        <p className="text-sm">
          {data.expectedAt ? `Arrives ${formatDateTime(data.expectedAt)}. ` : ""}
          {data.vehicleNo ? `Vehicle ${data.vehicleNo}. ` : ""}
          {data.note ?? ""}
        </p>
      ) : null}
      <Card>
        <CardContent className="p-0">
          <ul className="divide-y">
            {data.lines.map((line) => (
              <li
                key={line.lineNo}
                className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{line.variant.productName}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {line.variant.sku}
                  </span>
                </span>
                <span className="text-sm tabular-nums">{formatQty(milliQty(line.qtyMilli))}</span>
                <span className="text-sm text-muted-foreground">
                  {line.batchNo ? `Batch ${line.batchNo}` : "No batch"}
                  {line.expiryDate ? ` · expires ${formatDate(line.expiryDate)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {data.goodsReceipt?.number ? (
        <p className="text-sm">
          Received as{" "}
          <Link
            href={`/supplier/bills/${data.goodsReceipt.id}`}
            className="font-mono hover:underline"
          >
            {data.goodsReceipt.number}
          </Link>
        </p>
      ) : null}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${data.number}?`}
        description="The shop is told this delivery is not coming. Say why."
        confirmLabel="Cancel notice"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { path: `/asns/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Notice cancelled");
                setCancelling(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// SRM-10: the supplier's own documents

export function PortalDocuments() {
  const queryClient = useQueryClient();
  const documents = useQuery({
    queryKey: [...portalKeys.all, "documents"],
    queryFn: () =>
      api.get<SupplierDocumentDto[]>("/supplier-portal/documents", {
        ...NO_BRANCH,
        query: { status: "active" },
      }),
  });
  const mutation = usePortalMutation<SupplierDocumentDto>();
  const [adding, setAdding] = useState(false);
  const [withdrawing, setWithdrawing] = useState<SupplierDocumentDto | null>(null);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Title
          title="Documents"
          description="Your trade licence, BIN and TIN certificates, BSTI certificates and agreements. Keep them current: the shop is told before one expires."
        />
        <Button onClick={() => setAdding(true)}>
          <FileUp aria-hidden />
          Add document
        </Button>
      </div>
      {documents.isPending ? (
        <PageSkeleton rows={3} />
      ) : documents.isError ? (
        <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />
      ) : documents.data.length === 0 ? (
        <EmptyState
          icon={FileBadge2}
          title="No documents yet"
          description="Add your trade licence and certificates so the shop has them on file."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-y" aria-label="Your documents">
              {documents.data.map((document) => (
                <DocumentRow
                  key={document.id}
                  document={document}
                  href={`/api/v1/supplier-portal/documents/${document.id}/content`}
                  onRemove={() => setWithdrawing(document)}
                />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          {adding ? (
            <DocumentForm
              path="/supplier-portal/documents"
              upload={(input) => api.post(input.path, input.body, NO_BRANCH)}
              onDone={() => {
                setAdding(false);
                void queryClient.invalidateQueries({ queryKey: portalKeys.all });
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={withdrawing !== null}
        onOpenChange={(open) => (open ? null : setWithdrawing(null))}
        title={`Withdraw ${withdrawing?.title ?? "the document"}?`}
        description="The shop no longer counts it as current. Say why, for example a new one replaces it."
        confirmLabel="Withdraw"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) => {
          if (!withdrawing) return;
          mutation.mutate(
            { path: `/documents/${withdrawing.id}/withdraw`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Document withdrawn");
                setWithdrawing(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          );
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// SRM-09: consignment settlements, read-only

export function PortalConsignment() {
  const [page, setPage] = useState(1);
  const query = usePortalList<ConsignmentSettlementDto>("consignment-settlements", { page });
  return (
    <>
      <Title
        title="Consignment"
        description="When you supply on consignment, the shop settles what it sold each period; the amount then appears on your statement and is paid like a bill."
      />
      <PortalList
        caption="Consignment settlements"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/consignment/${row.id}`}
        columns={[
          { header: "Settlement", cell: (row) => <span className="font-mono">{row.number}</span> },
          { header: "Period", cell: (row) => settlementPeriod(row.periodFrom, row.periodTo) },
          { header: "Branch", cell: (row) => row.branch.name },
          {
            header: "Amount",
            align: "right",
            cell: (row) => <Money value={paisa(row.amountPaisa)} />,
          },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <span className="font-semibold tabular-nums">
                <Money value={paisa(row.amountPaisa)} />
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              {settlementPeriod(row.periodFrom, row.periodTo)} · {row.branch.name}
            </span>
          </>
        )}
        empty={{
          icon: PackageOpen,
          title: "No consignment settlements",
          description:
            "Settlements appear here when the shop sells goods you supply on consignment.",
        }}
      />
    </>
  );
}

export function PortalConsignmentPage({ id }: { id: string }) {
  const settlement = usePortalDocument<ConsignmentSettlementDto>("consignment-settlements", id);
  if (settlement.isPending) return <PageSkeleton rows={4} />;
  if (settlement.isError)
    return <ErrorState error={settlement.error} onRetry={() => void settlement.refetch()} />;
  const data = settlement.data;
  return (
    <>
      <Title
        title={`Settlement ${data.number}`}
        back={{ href: "/supplier/consignment", label: "Consignment" }}
      />
      <p className="text-sm text-muted-foreground">
        Goods of yours sold at {data.branch.name},{" "}
        {settlementPeriod(data.periodFrom, data.periodTo).toLowerCase()}, at your cost. The amount
        is on your statement and is paid like a bill.
      </p>
      {data.note ? <p className="text-sm">Note: {data.note}</p> : null}
      <ConsignmentLines lines={data.lines} totalPaisa={data.amountPaisa} />
    </>
  );
}
