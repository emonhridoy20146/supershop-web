"use client";

import {
  RIDER_TRIP_STATUS_LABELS,
  COURIER_PROVIDER_LABELS,
  ORDER_ONLINE_PAYMENT_STATUS_LABELS,
  type OrderOnlinePaymentDto,
  formatQty,
  milliQty,
  ORDER_RETURN_REASON_LABELS,
  ORDER_RETURN_REASONS,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  SUBSTITUTION_PREFERENCE_LABELS,
  paisa,
  type CatalogSearchResultDto,
  type MilliQty,
  type OrderDto,
  type OrderItemDto,
  type OrderReturnReason,
  type OrderRiderDto,
  type Paisa,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Bike,
  CheckCircle2,
  ClipboardCheck,
  HandCoins,
  MapPin,
  PackageCheck,
  PlayCircle,
  Send,
  Truck,
  Undo2,
  XCircle,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import type { HeaderAction } from "@/components/page-header";
import { canSendPayLink, isPaymentPending, PayLinkDialog } from "./pay-link-dialog";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { tripHref, TRIP_STATUS_TONES } from "@/features/trips/model";
import { ColdCheckPanel, isColdCheckRefusal } from "@/features/cold-chain/components";
import { geocodedNote, geocodedText } from "@/features/couriers/locations-model";
import { bookingActions, distanceText } from "@/features/couriers/model";
import { BookCourierDialog, ParcelPanel } from "@/features/couriers/parcel";
import { BookingStatus } from "@/features/couriers/shared-ui";
import { searchResultName } from "@/features/inventory/line-items";
import { mapLink, pointText } from "@/features/maps/geo";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { Textarea } from "@/components/ui/textarea";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatEta } from "@/lib/format";
import {
  addressText,
  allPicked,
  codDueFromError,
  deliveryLabel,
  orderActions,
  rejectedBody,
  type RefusedLine,
  isLate,
  overdueText,
  whenText,
  useOrder,
  useOrderStep,
  type OrderAction,
} from "./api";
import { OrderStatusBadge, orderKind } from "./board";
import { DeliveryProofCard, ProofFields } from "./delivery-proof";
import { CustomerPhone, DoorQrPanel, OrderCalls } from "./door";
import { cashPart } from "./door-model";
import { OrderProblemsCard } from "./problems-card";
import {
  codeAttemptsLeft,
  emptyProof,
  needsDoorProof,
  type ProofInput,
  proofBody,
  proofProblem,
} from "./proof";
import { ORDER_PAYMENT_LABELS } from "./online-payment";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

// The bay dialog lives with the dark-store board; it loads only when opened (05 §11).
const BayDialog = dynamic(async () => (await import("@/features/dark-store/board")).BayDialog);

const ITEM_STATUS_LABELS: Readonly<Record<OrderItemDto["status"], string>> = {
  pending: "To pick",
  picked: "Picked",
  short: "Short",
  substituted: "Substituted",
  removed: "Removed",
};

/** One line of the picking form: what was taken, or what replaced it. */
export interface PickLine {
  readonly pickedMilli: number | null;
  readonly substitute: CatalogSearchResultDto | null;
  /** ONL-19: for "call me first", the customer agreed to the replacement on the phone. */
  readonly customerApproved?: boolean;
}

/** ONL-22: weighed and measured lines are picked by the scale, not by the piece. */
export function isWeighed(unitCode: string): boolean {
  return ["kg", "g", "l", "ltr", "ml"].includes(unitCode.toLowerCase());
}

/** ONL-19: why a replacement cannot go out as entered, or null. */
export function substituteProblem(item: OrderItemDto, line: PickLine | undefined): string | null {
  if (!line?.substitute) return null;
  if (item.substitution === "skip") return "The customer asked to leave this out, not replace it";
  if (item.substitution === "call_me" && !line.customerApproved)
    return "Call the customer first and tick that they agreed";
  return null;
}

/** The pick body, lines with a quantity; a blank one is left as it is. */
export function pickBody(
  items: readonly OrderItemDto[],
  lines: Readonly<Record<string, PickLine>>,
) {
  return {
    lines: items.flatMap((item) => {
      const line = lines[item.id];
      if (!line || line.pickedMilli === null) return [];
      return [
        {
          itemId: item.id,
          pickedMilli: line.pickedMilli,
          substituteVariantId: line.substitute?.variantId ?? null,
          ...(line.substitute ? { customerApproved: line.customerApproved === true } : {}),
        },
      ];
    }),
  };
}

/** The form's starting point: what was picked already, else the ordered quantity. */
export function initialPick(items: readonly OrderItemDto[]): Record<string, PickLine> {
  return Object.fromEntries(
    items.map((item) => [
      item.id,
      { pickedMilli: item.pickedMilli ?? item.qtyMilli, substitute: null } satisfies PickLine,
    ]),
  );
}

const ACTION_LABELS: Readonly<Record<OrderAction, string>> = {
  confirm: "Confirm",
  "start-picking": "Start picking",
  pick: "Save picking",
  pack: "Pack (makes the sale)",
  assign: "Assign a rider",
  dispatch: "Out for delivery",
  deliver: "Mark delivered",
  cancel: "Cancel order",
  return: "Return order",
  "request-return": "Ask to bring it back",
};

const ACTION_ICONS = {
  confirm: CheckCircle2,
  "start-picking": PlayCircle,
  pick: ClipboardCheck,
  pack: PackageCheck,
  assign: Bike,
  dispatch: Truck,
  deliver: HandCoins,
  cancel: XCircle,
  return: Undo2,
  "request-return": Undo2,
} as const;

/** ONL-05…10: one online order — its lines, customer, delivery, cash and every step taken. */
export function StaffOrderPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const { can } = useSession();
  const order = useOrder(id);
  const step = useOrderStep(id);
  const [dialog, setDialog] = useState<
    "assign" | "deliver" | "cancel" | "return" | "request-return" | "book" | null
  >(null);
  const [coldOpen, setColdOpen] = useState(false);
  const [sendingLink, setSendingLink] = useState(false);
  const [bayOpen, setBayOpen] = useState(false);
  const parcelActions = bookingActions(order.data?.status ?? "", order.data?.courier ?? null, can);
  const crumbs = [{ label: "Online orders", href: "/online-orders" }];

  if (order.isPending) return <PageSkeleton rows={6} />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const data = order.data;
  const actions = orderActions(data, can);
  const courier = data.fulfilment === "courier";
  const run = (name: string, body?: unknown, done?: string) =>
    step.mutate(
      { step: name, body },
      {
        onSuccess: (next) =>
          toast.success(done ?? `Order ${next.number}: ${ORDER_STATUS_LABELS[next.status]}`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const handlers: Readonly<Record<OrderAction, () => void>> = {
    confirm: () => run("confirm"),
    "start-picking": () => run("start-picking"),
    pick: () => document.getElementById("pick-form")?.scrollIntoView({ behavior: "smooth" }),
    pack: () =>
      step.mutate(
        { step: "pack" },
        {
          onSuccess: () => toast.success(`Order ${data.number} packed; the sale is made`),
          onError: (error) => {
            // ONL-23 (D-206): the held amount could not be taken; the payer pays again.
            if (!isPaymentPending(error)) return toast.error(errorMessage(error));
            toast.error(errorMessage(error));
            if (can("order.manage") && canSendPayLink(data)) setSendingLink(true);
          },
        },
      ),
    assign: () => setDialog("assign"),
    dispatch: () =>
      step.mutate(
        { step: "dispatch" },
        {
          onSuccess: (next) =>
            toast.success(`Order ${next.number}: ${ORDER_STATUS_LABELS[next.status]}`),
          onError: (error) => {
            if (!isColdCheckRefusal(error)) return toast.error(errorMessage(error));
            toast.error("Check the cool box before this order leaves");
            setColdOpen(true);
          },
        },
      ),
    deliver: () => setDialog("deliver"),
    cancel: () => setDialog("cancel"),
    return: () => setDialog("return"),
    "request-return": () => setDialog("request-return"),
  };
  // The next step forward is the main button; the rest go to the header's actions. Once a rider
  // is assigned, sending the order out is the next step and changing the rider a side action.
  const forward = actions.includes("dispatch")
    ? "dispatch"
    : actions.find((action) => !["cancel", "return", "pick", "request-return"].includes(action));
  const others: HeaderAction[] = actions
    .filter((action) => action !== forward && action !== "pick")
    .map((action) => ({
      label: ACTION_LABELS[action],
      icon: ACTION_ICONS[action],
      onSelect: handlers[action],
      destructive: action === "cancel" || action === "return",
      disabled: step.isPending,
    }));
  // PAY-12 (D-204): the pay link goes again while the order waits for its payment.
  const linkAction: HeaderAction[] =
    can("order.manage") && canSendPayLink(data)
      ? [{ label: "Send the pay link", icon: Send, onSelect: () => setSendingLink(true) }]
      : [];
  // ONL-27 (D-209): a packed order waits in a handover bay; the picker sets or changes it here too.
  const bayAction: HeaderAction[] =
    data.status === "packed" && can("order.pick")
      ? [
          {
            label: data.bay ? "Change the handover bay" : "Set the handover bay",
            icon: MapPin,
            onSelect: () => setBayOpen(true),
          },
        ]
      : [];
  const ForwardIcon = forward ? ACTION_ICONS[forward] : null;
  const bookLabel = data.courier ? "Book again" : "Book courier";

  return (
    <>
      <DocumentPage
        title={`Order ${data.number}`}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={data.status} />
            <LegalHoldBadge subjectType="document" subjectId={data.id} />
          </span>
        }
        facts={[
          { label: "Placed", value: formatDateTime(data.placedAt) },
          { label: "How", value: orderKind(data) },
          { label: "When", value: whenText(data, formatDate) },
          ...(data.bay ? [{ label: "Handover bay", value: data.bay }] : []),
          ...(data.trip
            ? [
                {
                  label: "Rider trip",
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <Link href={tripHref(data.trip.id)} className="font-mono hover:underline">
                        {data.trip.number}
                      </Link>
                      <Badge tone={TRIP_STATUS_TONES[data.trip.status]}>
                        {RIDER_TRIP_STATUS_LABELS[data.trip.status]}
                      </Badge>
                    </span>
                  ),
                },
              ]
            : []),
          ...(data.etaAt
            ? [
                {
                  label: data.fulfilment === "pickup" ? "Ready by" : "Expected",
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {formatEta(data.etaAt)}
                      {isLate(data) ? <Badge tone="destructive">Late</Badge> : null}
                      {data.delayNotifiedAt ? (
                        <span className="text-xs text-muted-foreground">
                          (customer told {formatDateTime(data.delayNotifiedAt)})
                        </span>
                      ) : null}
                    </span>
                  ),
                },
              ]
            : []),
          { label: "Total", value: <Money value={paisa(data.totalPaisa)} /> },
          // ONL-17: placed by the customer's scheduled order.
          ...(data.scheduleId
            ? [
                {
                  label: "Scheduled order",
                  value: (
                    <Link
                      href={`/online-orders/schedules/${data.scheduleId}`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      See the schedule
                    </Link>
                  ),
                },
              ]
            : []),
          ...(courier
            ? [
                {
                  label: "Courier",
                  value: data.courier ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {COURIER_PROVIDER_LABELS[data.courier.courier]}
                      <BookingStatus status={data.courier.status} />
                    </span>
                  ) : (
                    "Not booked"
                  ),
                },
              ]
            : []),
          ...(data.deliverBy && !["delivered", "cancelled", "returned"].includes(data.status)
            ? [
                {
                  label: "Guideline",
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {data.handoverBy && data.status !== "out_for_delivery"
                        ? `hand over by ${formatDateTime(data.handoverBy)}, `
                        : ""}
                      deliver by {formatDateTime(data.deliverBy)}
                      {data.overdue && data.overdue.length > 0 ? (
                        <Badge tone="destructive">{overdueText(data.overdue)}</Badge>
                      ) : null}
                    </span>
                  ),
                },
              ]
            : []),
          ...(data.substitutionPreference
            ? [
                {
                  label: "If short",
                  value: SUBSTITUTION_PREFERENCE_LABELS[data.substitutionPreference],
                },
              ]
            : []),
        ]}
        primaryAction={
          forward && ForwardIcon ? (
            <Button
              onClick={handlers[forward]}
              disabled={step.isPending}
              aria-busy={step.isPending}
            >
              <ForwardIcon aria-hidden />
              {ACTION_LABELS[forward]}
            </Button>
          ) : parcelActions.includes("book") || parcelActions.includes("book-again") ? (
            <Button onClick={() => setDialog("book")}>
              <Truck aria-hidden />
              {bookLabel}
            </Button>
          ) : undefined
        }
        actions={[
          ...bayAction,
          ...linkAction,
          ...others,
          ...holdActions({
            subjectType: "document",
            documentType: "order",
            subject: { id: data.id, label: data.number },
          }),
        ]}
        tabs={[
          {
            value: "items",
            label: "Items",
            content: (
              <div className="flex flex-col gap-4">
                <ReturnRequestNotice order={data} />
                {data.status === "delivered" ? <OrderProblemsCard orderId={data.id} /> : null}
                {["packed", "out_for_delivery", "delivered"].includes(data.status) &&
                data.fulfilment !== "pickup" ? (
                  <ColdCheckPanel
                    orderId={data.id}
                    branchId={data.branch.id}
                    open={coldOpen}
                    onOpenChange={setColdOpen}
                  />
                ) : null}
                {data.status === "picking" && can("order.pick") ? (
                  <PickForm
                    key={data.events.length}
                    order={data}
                    onPaymentPending={
                      can("order.manage") && canSendPayLink(data)
                        ? () => setSendingLink(true)
                        : undefined
                    }
                  />
                ) : (
                  <ItemList order={data} />
                )}
              </div>
            ),
          },
          ...(courier
            ? [
                {
                  value: "parcel",
                  label: "Parcel",
                  content: <ParcelPanel order={data} onBook={() => setDialog("book")} />,
                },
              ]
            : []),
          {
            value: "customer",
            label: "Customer and delivery",
            content: (
              <div className="flex flex-col gap-4">
                <DeliveryProofCard order={data} />
                <CustomerCard order={data} />
                {data.fulfilment === "delivery" ? <OrderCalls orderId={data.id} /> : null}
              </div>
            ),
          },
          { value: "progress", label: "Progress", content: <Progress order={data} /> },
        ]}
        timeline={{ entityType: "order", entityId: data.id }}
      />
      {dialog === "book" ? (
        <BookCourierDialog
          order={data}
          previous={data.courier ?? null}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <Dialog open={dialog === "assign"} onOpenChange={(open) => setDialog(open ? "assign" : null)}>
        <DialogContent>
          {dialog === "assign" ? (
            <AssignForm key="assign" order={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog === "deliver"}
        onOpenChange={(open) => setDialog(open ? "deliver" : null)}
      >
        <DialogContent>
          {dialog === "deliver" ? (
            <DeliverForm key="deliver" order={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "cancel"}
        onOpenChange={(open) => setDialog(open ? "cancel" : null)}
        title={`Cancel order ${data.number}?`}
        description="The customer is told by SMS. Nothing has been sold yet, so no stock or money moves."
        confirmLabel="Cancel the order"
        destructive
        requireReason
        pending={step.isPending}
        onConfirm={(reason) => {
          run("cancel", { reason });
          setDialog(null);
        }}
      />
      <ReturnDialog
        order={data}
        open={dialog === "return"}
        onOpenChange={(open) => setDialog(open ? "return" : null)}
        pending={step.isPending}
        onReturn={(reason, restock, reasonCode) => {
          run("return", { reason, restock, reasonCode }, `Order ${data.number} returned`);
          setDialog(null);
        }}
      />
      {sendingLink ? <PayLinkDialog order={data} onClose={() => setSendingLink(false)} /> : null}
      {bayOpen ? <BayDialog order={data} onClose={() => setBayOpen(false)} /> : null}
      <Dialog
        open={dialog === "request-return"}
        onOpenChange={(open) => setDialog(open ? "request-return" : null)}
      >
        <DialogContent>
          {dialog === "request-return" ? (
            <RequestReturnForm order={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** ONL-31: the rider cannot deliver and asks the branch to take the order back, with a reason. */
export function RequestReturnForm({ order, onDone }: { order: OrderDto; onDone: () => void }) {
  const step = useOrderStep(order.id);
  const [reason, setReason] = useState<OrderReturnReason | "">("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!reason) return;
        step.mutate(
          {
            step: "return-request",
            body: { reason, ...(note.trim() ? { note: note.trim() } : {}) },
          },
          {
            onSuccess: () => {
              toast.success(`The branch is told to take back ${order.number}`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Bring {order.number} back?</DialogTitle>
        <DialogDescription>
          The branch is told why. Keep the goods and the cash; the branch returns the order when you
          are back.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="request-reason"
        label="Why"
        required
        error={tried && !reason ? "Choose why" : undefined}
      >
        <SelectControl
          id="request-reason"
          value={reason}
          onChange={(value) => setReason(value as OrderReturnReason)}
          placeholder="Choose why"
          invalid={tried && !reason}
          options={ORDER_RETURN_REASONS.map((value) => ({
            value,
            label: ORDER_RETURN_REASON_LABELS[value],
          }))}
        />
      </Field>
      <Field id="request-note" label="Note (optional)">
        <Textarea
          id="request-note"
          rows={2}
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={step.error ? errorMessage(step.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={step.isPending} aria-busy={step.isPending}>
          <Undo2 aria-hidden />
          Ask to bring it back
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ONL-31: the rider's request, shown to the branch until the order is returned or delivered. */
function ReturnRequestNotice({ order }: { order: OrderDto }) {
  const request = order.returnRequest;
  if (!request || order.status !== "out_for_delivery") return null;
  return (
    <Alert tone="warning" title="The rider asked to bring this order back">
      {ORDER_RETURN_REASON_LABELS[request.reason]}
      {request.note ? `: “${request.note}”` : ""} — {request.by?.name ?? "rider"},{" "}
      {formatDateTime(request.at)}. Return the order when the goods are back.
    </Alert>
  );
}

function ItemList({ order }: { order: OrderDto }) {
  return (
    <Card>
      <CardContent className="p-0">
        <ul className="divide-y">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4 sm:px-6"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-medium">{item.variant.productName}</span>
                <span className="font-mono text-xs text-muted-foreground">{item.variant.sku}</span>
                {item.substitute ? (
                  <span className="text-sm text-info-strong">
                    Replaced by {item.substitute.name} ({item.substitute.sku})
                  </span>
                ) : null}
                {item.note ? (
                  <span className="text-sm text-muted-foreground">“{item.note}”</span>
                ) : null}
              </span>
              <span className="flex items-center gap-3 text-sm sm:flex-col sm:items-end sm:gap-1">
                <span className="tabular-nums">
                  {formatQty(milliQty(item.qtyMilli))} {item.variant.unitCode}
                  {item.pickedMilli !== null && item.pickedMilli !== item.qtyMilli
                    ? ` → ${formatQty(milliQty(item.pickedMilli))}`
                    : ""}
                </span>
                <span className="font-medium tabular-nums">
                  <Money value={paisa(item.lineTotalPaisa)} />
                </span>
                {item.status !== "pending" || order.status === "picking" ? (
                  <Badge
                    tone={
                      item.status === "picked"
                        ? "success"
                        : item.status === "pending"
                          ? "neutral"
                          : "warning"
                    }
                  >
                    {ITEM_STATUS_LABELS[item.status]}
                  </Badge>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        <Totals order={order} />
      </CardContent>
    </Card>
  );
}

/** ONL-14: where the order's online prepayment stands (what was paid, refunded, and by when). */
function OnlinePaymentRows({ payment }: { payment: OrderOnlinePaymentDto }) {
  const rows: { label: string; value: ReactNode }[] = [
    { label: "Online payment", value: ORDER_ONLINE_PAYMENT_STATUS_LABELS[payment.status] },
    // ONL-23 (D-206): held on the customer's account; what is picked is taken at packing.
    ...(payment.heldPaisa > 0
      ? [{ label: "Held, taken at packing", value: <Money value={paisa(payment.heldPaisa)} /> }]
      : []),
    { label: "Paid online", value: <Money value={paisa(payment.paidPaisa)} /> },
    ...(payment.refundedPaisa > 0
      ? [{ label: "Refunded online", value: <Money value={paisa(payment.refundedPaisa)} /> }]
      : []),
    ...(payment.status === "awaiting" && payment.payBy
      ? [{ label: "Cancelled if unpaid at", value: formatDateTime(payment.payBy) }]
      : []),
  ];
  return (
    <>
      {rows.map((row) => (
        <div key={row.label} className="flex justify-between gap-2 text-muted-foreground">
          <dt>{row.label}</dt>
          <dd className="text-right tabular-nums">{row.value}</dd>
        </div>
      ))}
    </>
  );
}

function Totals({ order }: { order: OrderDto }) {
  const rows: [string, number, boolean][] = [
    ["Items", order.subtotalPaisa, false],
    ["Offers and coupon", order.discountPaisa, true],
    ...(order.fulfilment !== "pickup"
      ? ([
          [
            order.fulfilment === "courier"
              ? "Courier delivery"
              : deliveryLabel(order.deliveryVatPaisa, order.deliveryVatRateBp),
            order.deliveryFeePaisa,
            false,
          ],
        ] as [string, number, boolean][])
      : []),
    ["Points", order.pointsValuePaisa, true],
    // ONL-31: goods refused at the door came back from the sale.
    ["Refused at the door", order.rejectedPaisa ?? 0, true],
  ];
  return (
    <dl className="flex flex-col gap-1 border-t px-4 py-3 text-sm sm:px-6">
      {rows
        .filter(([, amount, discount]) => !discount || amount > 0)
        .map(([label, amount, discount]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">
              {discount ? "−" : ""}
              <Money value={paisa(amount)} />
            </dd>
          </div>
        ))}
      <div className="flex justify-between gap-2 border-t pt-2 font-semibold">
        <dt>Total</dt>
        <dd className="tabular-nums">
          <Money value={paisa(order.totalPaisa)} />
        </dd>
      </div>
      {order.paymentMethod === "cod" && order.codDuePaisa > 0 ? (
        <div className="flex justify-between gap-2 text-muted-foreground">
          <dt>Cash to collect</dt>
          <dd className="tabular-nums">
            <Money value={paisa(order.codDuePaisa)} />
          </dd>
        </div>
      ) : null}
      {order.onlinePayment ? <OnlinePaymentRows payment={order.onlinePayment} /> : null}
    </dl>
  );
}

/** ONL-06: picking on a phone — the quantity taken per line, or a replacement product. */
function PickForm({
  order,
  onPaymentPending,
}: {
  order: OrderDto;
  /** ONL-23: the held amount could not be taken; offer to send the pay link again. */
  onPaymentPending?: () => void;
}) {
  const step = useOrderStep(order.id);
  const [lines, setLines] = useState<Record<string, PickLine>>(() => initialPick(order.items));
  const set = (itemId: string, patch: Partial<PickLine>) =>
    setLines((current) => {
      const before = current[itemId] ?? { pickedMilli: null, substitute: null };
      return { ...current, [itemId]: { ...before, ...patch } };
    });
  const body = pickBody(order.items, lines);
  const subProblems = order.items
    .map((item) => substituteProblem(item, lines[item.id]))
    .filter((problem): problem is string => problem !== null);
  return (
    <Card id="pick-form">
      <CardHeader>
        <CardTitle className="text-base">Pick the order</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          Enter what you took for each line: less than ordered is short, 0 takes it off. A
          replacement is sold at its own shelf price. Save, then pack.
        </p>
        <ul className="flex flex-col gap-4">
          {order.items.map((item) => {
            const line = lines[item.id] ?? { pickedMilli: null, substitute: null };
            return (
              <li key={item.id} className="flex flex-col gap-2 rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{item.variant.productName}</span>
                    <span className="text-xs text-muted-foreground">
                      Ordered {formatQty(milliQty(item.qtyMilli))} {item.variant.unitCode} ·{" "}
                      <span className="font-mono">{item.variant.sku}</span>
                      {item.substitution
                        ? ` · if short: ${SUBSTITUTION_PREFERENCE_LABELS[item.substitution].toLowerCase()}`
                        : ""}
                    </span>
                    {isWeighed(item.variant.unitCode) ? (
                      <span className="text-xs text-muted-foreground">
                        Weighed: enter what the scale shows; the customer pays for that weight.
                      </span>
                    ) : null}
                  </span>
                  <Badge tone={item.status === "pending" ? "neutral" : "success"}>
                    {ITEM_STATUS_LABELS[item.status]}
                  </Badge>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field id={`pick-${item.id}`} label="Taken">
                    <QtyInput
                      id={`pick-${item.id}`}
                      value={line.pickedMilli === null ? null : milliQty(line.pickedMilli)}
                      onChange={(value: MilliQty | null) => set(item.id, { pickedMilli: value })}
                      unit={item.variant.unitCode}
                      allowsFraction={isWeighed(item.variant.unitCode)}
                    />
                  </Field>
                  {item.substitution === "skip" ? (
                    <p className="flex flex-col gap-1 text-sm">
                      <span className="font-medium">Replace with</span>
                      <span className="text-muted-foreground">
                        Not wanted: the customer asked to leave it out if it is short.
                      </span>
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`sub-${item.id}`} className="text-sm font-medium">
                        Replace with (optional)
                      </label>
                      <EntityPicker<CatalogSearchResultDto>
                        id={`sub-${item.id}`}
                        value={line.substitute}
                        onChange={(value) => set(item.id, { substitute: value })}
                        search={searchCatalog}
                        getKey={(result) => result.variantId}
                        renderOption={(result) => (
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate">{searchResultName(result)}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {result.sku}
                            </span>
                          </span>
                        )}
                        renderValue={(result) => searchResultName(result)}
                        placeholder="Search a product"
                        queryKey={["catalog", "search"]}
                      />
                      {item.substitution === "call_me" && line.substitute ? (
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={line.customerApproved === true}
                            onChange={(event) =>
                              set(item.id, { customerApproved: event.target.checked })
                            }
                            className="size-4 accent-primary"
                          />
                          The customer agreed on the phone
                        </label>
                      ) : null}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <FormError message={subProblems[0] ?? (step.error ? errorMessage(step.error) : null)} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={body.lines.length === 0 || subProblems.length > 0 || step.isPending}
            aria-busy={step.isPending}
            onClick={() =>
              step.mutate(
                { step: "pick", body },
                { onSuccess: () => toast.success("Picking saved") },
              )
            }
          >
            <ClipboardCheck aria-hidden />
            Save picking
          </Button>
          <Button
            disabled={!allPicked(order.items) || step.isPending}
            onClick={() =>
              step.mutate(
                { step: "pack" },
                {
                  onSuccess: (next) =>
                    toast.success(`Packed; sale ${next.sale?.invoiceNo ?? ""} made`),
                  onError: (error) => {
                    if (isPaymentPending(error)) onPaymentPending?.();
                  },
                },
              )
            }
          >
            <PackageCheck aria-hidden />
            Pack (makes the sale)
          </Button>
        </div>
        {!allPicked(order.items) ? (
          <p className="text-xs text-muted-foreground">Save every line before packing.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * INT-15 (D-216): what the map service read from the typed address, kept beside it. The typed
 * address stays what the order was priced and zoned on.
 */
function MapReading({ order }: { order: OrderDto }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">Map reading</dt>
      <dd>
        {order.geocoded ? (
          <>
            {geocodedText(order.geocoded)}
            <span className="block text-xs text-muted-foreground">
              {geocodedNote(order.geocoded)}
            </span>
            {order.geocoded.location ? (
              <a
                href={mapLink(order.geocoded.location)}
                target="_blank"
                rel="noreferrer"
                aria-label={`The point read, ${pointText(order.geocoded.location)}, on a map (opens in a new tab)`}
                className="block text-xs text-primary underline-offset-4 hover:underline"
              >
                {pointText(order.geocoded.location)}
              </a>
            ) : null}
          </>
        ) : (
          <span className="text-muted-foreground">Not read by the map service</span>
        )}
      </dd>
    </div>
  );
}

function CustomerCard({ order }: { order: OrderDto }) {
  const address = addressText(order.address);
  return (
    <Card>
      <CardContent className="grid gap-4 pt-6 text-sm sm:grid-cols-2">
        <dl className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Customer</dt>
            <dd>
              <Link
                href={`/customers/${order.customer.id}`}
                className="font-medium hover:underline"
              >
                {order.customer.name}
              </Link>{" "}
              <span className="font-mono text-xs text-muted-foreground">{order.customer.code}</span>
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Contact</dt>
            <dd>
              {order.contactName} · <CustomerPhone order={order} />
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">From</dt>
            <dd>
              {ORDER_SOURCE_LABELS[order.source]}
              {order.enteredBy ? ` (keyed by ${order.enteredBy.name})` : ""}
            </dd>
          </div>
          {order.note ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Note</dt>
              <dd>“{order.note}”</dd>
            </div>
          ) : null}
        </dl>
        <dl className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">
              {order.fulfilment === "pickup" ? "Pickup at" : "Deliver to"}
            </dt>
            <dd>
              {order.fulfilment === "pickup" ? order.branch.name : (address ?? "—")}
              {order.zone ? (
                <span className="block text-xs text-muted-foreground">Zone {order.zone.name}</span>
              ) : null}
              {order.fulfilment !== "pickup" && order.distanceM != null ? (
                <span className="block text-xs text-muted-foreground">
                  {distanceText(order.distanceM)} from the shop
                </span>
              ) : null}
            </dd>
          </div>
          {order.fulfilment === "pickup" ? null : <MapReading order={order} />}
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Payment</dt>
            <dd>
              {ORDER_PAYMENT_LABELS[order.paymentMethod]}
              {order.couponCode ? ` · coupon ${order.couponCode}` : ""}
              {order.pointsRedeemed > 0 ? ` · ${order.pointsRedeemed} points` : ""}
            </dd>
          </div>
          {order.assignedTo ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Rider</dt>
              <dd>{order.assignedTo.name}</dd>
            </div>
          ) : null}
          {order.sale ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Sale</dt>
              <dd>
                <Link href={`/sales/${order.sale.id}`} className="font-mono hover:underline">
                  {order.sale.invoiceNo}
                </Link>
              </dd>
            </div>
          ) : null}
          {order.codCollectedPaisa !== null ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Cash collected</dt>
              <dd>
                <Money value={paisa(order.codCollectedPaisa)} />
                {order.codQrPaisa ? (
                  <>
                    {" "}
                    and <Money value={paisa(order.codQrPaisa)} /> by Bangla QR
                  </>
                ) : null}
                {order.codSettledAt
                  ? ` · handed in ${formatDateTime(order.codSettledAt)}`
                  : " · not yet handed in to a drawer"}
              </dd>
            </div>
          ) : null}
          {order.cancelReason ? (
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">Reason</dt>
              <dd>{order.cancelReason}</dd>
            </div>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  );
}

function Progress({ order }: { order: OrderDto }) {
  if (order.events.length === 0)
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No steps yet"
        description="Steps appear as the order moves."
      />
    );
  return (
    <Card>
      <CardContent className="pt-6">
        <ol className="flex flex-col gap-4">
          {[...order.events].reverse().map((event, index) => (
            <li key={`${event.status}-${event.at}-${index}`} className="flex gap-3">
              <span
                className={cn(
                  "mt-1 size-2.5 shrink-0 rounded-full",
                  index === 0 ? "bg-primary" : "bg-muted-foreground/40",
                )}
                aria-hidden
              />
              <span className="flex flex-col gap-0.5 text-sm">
                <span className="font-medium">{ORDER_STATUS_LABELS[event.status]}</span>
                <span className="text-muted-foreground">
                  {formatDateTime(event.at)}
                  {event.actor ? ` · ${event.actor.name}` : ""}
                </span>
                {event.note ? <span>“{event.note}”</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** ONL-08: who takes it out; the API accepts only branch staff who may deliver. */
function AssignForm({ order, onDone }: { order: OrderDto; onDone: () => void }) {
  const step = useOrderStep(order.id);
  const [rider, setRider] = useState(order.assignedTo?.id ?? "");
  const riders = useQuery({
    queryKey: ["orders", "riders", order.branch.id],
    queryFn: () =>
      api.get<OrderRiderDto[]>("/orders/riders", { query: { branchId: order.branch.id } }),
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!rider) return;
        step.mutate(
          { step: "assign", body: { userId: rider } },
          {
            onSuccess: (next) => {
              toast.success(`${next.assignedTo?.name ?? "Rider"} takes order ${next.number}`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Assign a rider</DialogTitle>
        <DialogDescription>
          Order {order.number} to {addressText(order.address) ?? order.contactName}.
        </DialogDescription>
      </DialogHeader>
      {riders.isError ? (
        <Alert tone="warning" title="The staff list could not be loaded">
          {errorMessage(riders.error)}
        </Alert>
      ) : (
        <Field
          id="rider"
          label="Rider"
          hint={
            riders.data && riders.data.length === 0
              ? "Nobody at this branch may deliver yet: give a staff member the Delivery role."
              : "Staff of this branch who may deliver orders."
          }
        >
          <SelectControl
            id="rider"
            value={rider}
            onChange={setRider}
            placeholder={riders.isPending ? "Loading…" : "Choose a person"}
            options={(riders.data ?? []).map((user) => ({
              value: user.id,
              label:
                user.outForDelivery > 0
                  ? `${user.name} (${user.outForDelivery} out now)`
                  : user.name,
            }))}
            disabled={riders.isPending}
          />
        </Field>
      )}
      <FormError message={step.error ? errorMessage(step.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!rider || step.isPending} aria-busy={step.isPending}>
          <Bike aria-hidden />
          Assign
        </Button>
      </DialogFooter>
    </form>
  );
}

/** ONL-08: handed over; the cash taken must be what is due. */
export function DeliverForm({ order, onDone }: { order: OrderDto; onDone: () => void }) {
  const step = useOrderStep(order.id);
  const cod = order.paymentMethod === "cod";
  const atDoor = needsDoorProof(order);
  const [proof, setProof] = useState<ProofInput>(emptyProof);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [amount, setAmount] = useState<Paisa | null>(cod ? paisa(order.codDuePaisa) : paisa(0));
  const [tried, setTried] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [refused, setRefused] = useState<Record<string, RefusedLine>>({});
  // The API works the cash out again with refused goods; it says the new amount when it differs.
  const [newDue, setNewDue] = useState<number | null>(null);
  // ONL-30: part or all of the cash due paid by Bangla QR at the door.
  const [byQr, setByQr] = useState(false);
  const [qrPaid, setQrPaid] = useState<{ id: string; amountPaisa: number } | null>(null);
  const rejected = refusing ? rejectedBody(order.items, refused) : [];
  const due = newDue ?? order.codDuePaisa;
  const cashDue = cashPart(due, qrPaid?.amountPaisa ?? 0);
  const wrong =
    cod &&
    rejected.length === 0 &&
    amount !== cashPart(order.codDuePaisa, qrPaid?.amountPaisa ?? 0);
  const items = order.items.filter((item) => item.status !== "removed");
  const setLine = (itemId: string, patch: Partial<RefusedLine>) =>
    setRefused((current) => {
      const before = current[itemId] ?? { qtyMilli: null, reason: "customer_refused" as const };
      return { ...current, [itemId]: { ...before, ...patch } };
    });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (wrong || amount === null || (atDoor && proofProblem(proof))) return;
        setCodeError(null);
        step.mutate(
          {
            step: "deliver",
            body: {
              codCollectedPaisa: amount,
              ...(qrPaid ? { codQrIntentId: qrPaid.id } : {}),
              ...(rejected.length > 0 ? { rejected } : {}),
              ...(atDoor ? proofBody(proof) : {}),
            },
          },
          {
            onSuccess: (next) => {
              toast.success(`Order ${next.number} delivered`);
              onDone();
            },
            onError: (error) => {
              const left = codeAttemptsLeft(error);
              if (left !== null)
                setCodeError(
                  left > 0
                    ? `${errorMessage(error)}. ${left} ${left === 1 ? "try" : "tries"} left.`
                    : errorMessage(error),
                );
              const recalculated = codDueFromError(error);
              if (recalculated !== null && rejected.length > 0) {
                setNewDue(recalculated);
                setAmount(cashPart(recalculated, qrPaid?.amountPaisa ?? 0));
              }
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {order.fulfilment === "pickup" ? "Handed over at the shop" : "Delivered"}
        </DialogTitle>
        <DialogDescription>
          {cod ? (
            <>
              Collect <Money value={cashDue} /> in cash
              {qrPaid ? (
                <>
                  {" "}
                  (<Money value={paisa(qrPaid.amountPaisa)} /> paid by Bangla QR)
                </>
              ) : null}
              {newDue !== null ? " now that some goods came back" : ""}.
            </>
          ) : (
            "Paid on the customer's credit account: nothing to collect."
          )}
        </DialogDescription>
      </DialogHeader>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={refusing}
          onCheckedChange={(value) => {
            setRefusing(value === true);
            setNewDue(null);
            if (cod) setAmount(cashPart(order.codDuePaisa, qrPaid?.amountPaisa ?? 0));
          }}
        />
        The customer did not take everything
      </label>
      {refusing ? (
        <fieldset className="flex flex-col gap-3 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Coming back</legend>
          {items.map((item) => {
            const sent = item.pickedMilli ?? item.qtyMilli;
            const line = refused[item.id];
            return (
              <div key={item.id} className="grid gap-2 sm:grid-cols-[1fr_8rem_12rem] sm:items-end">
                <span className="flex min-w-0 flex-col text-sm">
                  <span className="font-medium break-words">
                    {item.substitute?.name ?? item.variant.productName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Sent {formatQty(milliQty(sent))} {item.variant.unitCode}
                  </span>
                </span>
                <QtyInput
                  aria-label={`Refused of ${item.substitute?.name ?? item.variant.productName}`}
                  value={line?.qtyMilli ? milliQty(line.qtyMilli) : null}
                  onChange={(value: MilliQty | null) => {
                    setNewDue(null);
                    setLine(item.id, { qtyMilli: value === null ? null : Math.min(value, sent) });
                  }}
                  unit={item.variant.unitCode}
                  allowsFraction={isWeighed(item.variant.unitCode)}
                />
                <SelectControl
                  id={`refused-reason-${item.id}`}
                  ariaLabel={`Why ${item.substitute?.name ?? item.variant.productName} came back`}
                  value={line?.reason ?? "customer_refused"}
                  onChange={(value) => setLine(item.id, { reason: value as OrderReturnReason })}
                  placeholder="Why"
                  options={ORDER_RETURN_REASONS.map((value) => ({
                    value,
                    label: ORDER_RETURN_REASON_LABELS[value],
                  }))}
                />
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">
            The refused goods are returned from the sale and the cash due is worked out again.
          </p>
        </fieldset>
      ) : null}
      {atDoor ? (
        <ProofFields order={order} value={proof} onChange={setProof} error={codeError} />
      ) : null}
      {cod && order.status === "out_for_delivery" && due > 0 && !qrPaid ? (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={byQr} onCheckedChange={(value) => setByQr(value === true)} />
          The customer pays by Bangla QR
        </label>
      ) : null}
      {byQr && !qrPaid ? (
        <DoorQrPanel
          orderId={order.id}
          due={due}
          onPaid={(intent) => {
            setQrPaid(intent);
            setAmount(cashPart(due, intent.amountPaisa));
          }}
        />
      ) : null}
      {cod ? (
        <Field
          id="cod-collected"
          label="Cash taken"
          error={tried && wrong ? "The cash taken must be what is due" : undefined}
        >
          <MoneyInput id="cod-collected" value={amount} onChange={setAmount} />
        </Field>
      ) : null}
      {newDue !== null ? (
        <Alert tone="info" title="Cash due worked out again">
          With these goods coming back, collect <Money value={paisa(newDue)} />. Check the cash and
          press Delivered again.
        </Alert>
      ) : (
        <FormError
          message={
            step.error && codeAttemptsLeft(step.error) === null ? errorMessage(step.error) : null
          }
        />
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={step.isPending} aria-busy={step.isPending}>
          <HandCoins aria-hidden />
          Delivered
        </Button>
      </DialogFooter>
    </form>
  );
}

function ReturnDialog({
  order,
  open,
  onOpenChange,
  pending,
  onReturn,
}: {
  order: OrderDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onReturn: (reason: string, restock: boolean, reasonCode: OrderReturnReason) => void;
}) {
  const [restock, setRestock] = useState(true);
  const [reasonCode, setReasonCode] = useState<OrderReturnReason>(
    order.returnRequest?.reason ?? "customer_refused",
  );
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Return order ${order.number}?`}
      description={
        order.codCollectedPaisa !== null
          ? "The whole sale is returned and the cash taken is paid back from the drawer."
          : "The whole sale is returned; the cash on delivery is no longer due."
      }
      confirmLabel="Return the order"
      destructive
      requireReason
      pending={pending}
      onConfirm={(reason) => onReturn(reason, restock, reasonCode)}
    >
      <Field id="return-reason-code" label="Reason">
        <SelectControl
          id="return-reason-code"
          value={reasonCode}
          onChange={(value) => setReasonCode(value as OrderReturnReason)}
          placeholder="Reason"
          options={ORDER_RETURN_REASONS.map((value) => ({
            value,
            label: ORDER_RETURN_REASON_LABELS[value],
          }))}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={restock} onCheckedChange={(value) => setRestock(value === true)} />
        The goods go back on the shelf (untick for damaged goods)
      </label>
    </ConfirmDialog>
  );
}
