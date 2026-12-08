"use client";

import {
  DELIVERY_SPEED_LABELS,
  formatQty,
  milliQty,
  ORDER_STATUS_LABELS,
  paisa,
  type OrderFulfilment,
  type OrderOnlinePaymentDto,
  type OrderStatus,
  type StoreOrderDto,
  SUBSTITUTION_PREFERENCE_LABELS,
} from "@supershop/shared";
import { LifeBuoy, Check, CreditCard, PackageCheck, RotateCcw, XCircle } from "lucide-react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money } from "@/components/money";
import { errorMessage } from "@/features/settings/common";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatEta } from "@/lib/format";
import { storeApi, storeKeys, useStoreOrder } from "./api";
import { deliveryLabel } from "@/features/orders/api";
import { onlinePaymentNote, payPath } from "@/features/orders/online-payment";
import { addressLine } from "./address";
import { MyOrderProblems } from "./problems";
import { useStore } from "./store-state";
import { RiderPanel } from "./tracking";

/** The steps an order goes through; a pickup is handed over at the shop (ONL-05). */
export function orderSteps(fulfilment: OrderFulfilment): readonly OrderStatus[] {
  return fulfilment === "pickup"
    ? ["placed", "confirmed", "picking", "packed", "delivered"]
    : ["placed", "confirmed", "picking", "packed", "out_for_delivery", "delivered"];
}

/** How far along the steps the order is: the index of its step, or -1 when it stopped. */
export function stepIndex(status: OrderStatus, fulfilment: OrderFulfilment): number {
  return orderSteps(fulfilment).indexOf(status);
}

export function stepLabel(status: OrderStatus, fulfilment: OrderFulfilment): string {
  if (status === "delivered" && fulfilment === "pickup") return "Collected";
  if (status === "packed" && fulfilment === "pickup") return "Ready to collect";
  return ORDER_STATUS_LABELS[status];
}

/** The steps as a row of ticks; the current one is marked for screen readers. */
export function OrderProgress({
  status,
  fulfilment,
}: {
  status: OrderStatus;
  fulfilment: OrderFulfilment;
}) {
  const steps = orderSteps(fulfilment);
  const current = stepIndex(status, fulfilment);
  return (
    <ol className="flex flex-col gap-0 sm:flex-row sm:gap-2" aria-label="Order progress">
      {steps.map((step, index) => {
        const done = index <= current;
        return (
          <li
            key={step}
            aria-current={index === current ? "step" : undefined}
            className="flex flex-1 items-center gap-2 py-1 sm:flex-col sm:items-start"
          >
            <span
              className={cn(
                "grid size-6 shrink-0 place-content-center rounded-full border text-xs",
                done ? "border-primary bg-primary text-primary-foreground" : "bg-background",
              )}
              aria-hidden
            >
              {done ? <Check className="size-3.5" /> : index + 1}
            </span>
            <span className={cn("text-sm", done ? "font-medium" : "text-muted-foreground")}>
              {stepLabel(step, fulfilment)}
              <span className="sr-only">{done ? " (done)" : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** How the shopper pays this order, in one line. */
function paymentText(order: StoreOrderDto): string {
  if (order.paymentMethod === "credit") return "On your account (baki)";
  if (order.paymentMethod === "online")
    return order.onlinePayment?.status === "paid" ? "Paid online" : "To pay online";
  return order.fulfilment === "pickup" ? "Pay at the shop when you collect" : "Cash on delivery";
}

/** ONL-14: an order paid online is confirmed only once paid; until then, pay now. */
function AwaitingPayment({ payment }: { payment: OrderOnlinePaymentDto }) {
  const path = payPath(payment.payUrl);
  return (
    <Alert
      tone="warning"
      title={
        payment.payBy
          ? `Pay by ${formatDateTime(payment.payBy)} to confirm the order`
          : "Pay now to confirm the order"
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>
          {onlinePaymentNote(payment)} An unpaid order is cancelled at that time. To pay:{" "}
          <Money value={paisa(payment.amountPaisa)} className="font-semibold" />
        </span>
        {path ? (
          <Button asChild>
            <Link href={path}>
              <CreditCard aria-hidden />
              Pay now
            </Link>
          </Button>
        ) : null}
      </div>
    </Alert>
  );
}

/** ONL-02: the customer's order — where it is, what is in it, and what it costs. */
export function StoreOrderPage({ id }: { id: string }) {
  const order = useStoreOrder(id);
  if (order.isPending) return <PageSkeleton rows={5} />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const data = order.data;
  const stopped = stepIndex(data.status, data.fulfilment) < 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="flex items-center gap-2 text-sm font-medium text-success-strong">
          <PackageCheck className="size-4" aria-hidden />
          Order {data.number}
        </p>
        <h1 className="text-2xl font-semibold">
          {stopped
            ? ORDER_STATUS_LABELS[data.status]
            : data.status === "placed"
              ? "Thank you, your order is placed"
              : stepLabel(data.status, data.fulfilment)}
        </h1>
        <p className="text-sm text-muted-foreground">
          Placed {formatDateTime(data.placedAt)} at {data.branch.name}. We send an SMS as it moves.
        </p>
        {data.scheduleId ? (
          <Link
            href={`/my-account/schedules/${data.scheduleId}`}
            className="self-start text-sm text-primary underline-offset-4 hover:underline"
          >
            Placed by your regular order
          </Link>
        ) : null}
      </div>

      {data.onlinePayment?.status === "awaiting" ? (
        <AwaitingPayment payment={data.onlinePayment} />
      ) : null}

      {stopped ? (
        <Alert
          tone="warning"
          title={
            data.status === "cancelled" ? "This order was cancelled" : "This order was returned"
          }
        >
          Nothing is owed for it. Call the shop if you have a question.
        </Alert>
      ) : (
        <OrderProgress status={data.status} fulfilment={data.fulfilment} />
      )}

      {data.rider ? <RiderPanel rider={data.rider} /> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Items</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {data.items.map((item) => (
                <li key={item.variantId} className="flex justify-between gap-3 px-6 py-3 text-sm">
                  <span className="min-w-0 break-words">
                    {item.name}{" "}
                    <span className="text-muted-foreground">
                      × {formatQty(milliQty(item.qtyMilli))}
                    </span>
                    {item.substitute ? (
                      <span className="block text-xs text-muted-foreground">
                        Sent instead: {item.substitute.name}
                      </span>
                    ) : null}
                    {item.substitution && item.substitution !== data.substitutionPreference ? (
                      <span className="block text-xs text-muted-foreground">
                        If it runs out:{" "}
                        {SUBSTITUTION_PREFERENCE_LABELS[item.substitution].toLowerCase()}
                      </span>
                    ) : null}
                  </span>
                  <span className="tabular-nums">
                    <Money value={paisa(item.lineTotalPaisa)} />
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {data.fulfilment === "pickup" ? "Pickup" : "Delivery"}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            {data.address ? (
              <p>
                {addressLine({ ...data.address, landmark: undefined })}
                {data.address.landmark ? (
                  <span className="block text-muted-foreground">Near {data.address.landmark}</span>
                ) : null}
              </p>
            ) : (
              <p>At {data.branch.name}</p>
            )}
            {data.fulfilment === "delivery" && data.speed && data.speed !== "scheduled" ? (
              <p>{DELIVERY_SPEED_LABELS[data.speed]} delivery</p>
            ) : data.slotDate ? (
              <p>
                {formatDate(data.slotDate)}
                {data.slot ? `, ${data.slot.startTime}–${data.slot.endTime}` : ""}
              </p>
            ) : null}
            {data.etaAt && !["delivered", "cancelled", "returned"].includes(data.status) ? (
              <p className="font-medium">
                {data.fulfilment === "pickup" ? "Ready by" : "Expected by"} {formatEta(data.etaAt)}
              </p>
            ) : null}
            <p>{paymentText(data)}</p>
            {data.onlinePayment && data.onlinePayment.status !== "awaiting" ? (
              <p className="text-muted-foreground">
                {onlinePaymentNote(data.onlinePayment)}
                {data.onlinePayment.refundedPaisa > 0 ? (
                  <>
                    {" "}
                    <Money value={paisa(data.onlinePayment.refundedPaisa)} /> sent back to you.
                  </>
                ) : null}
              </p>
            ) : null}
            {data.substitutionPreference ? (
              <p>
                If something runs out:{" "}
                {SUBSTITUTION_PREFERENCE_LABELS[data.substitutionPreference].toLowerCase()}
              </p>
            ) : null}
            {data.note ? <p className="text-muted-foreground">“{data.note}”</p> : null}
            <dl className="flex flex-col gap-1 border-t pt-3">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Items</dt>
                <dd className="tabular-nums">
                  <Money value={paisa(data.subtotalPaisa)} />
                </dd>
              </div>
              {data.discountPaisa > 0 ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Offers and coupons</dt>
                  <dd className="text-success-strong tabular-nums">
                    −<Money value={paisa(data.discountPaisa)} />
                  </dd>
                </div>
              ) : null}
              {data.fulfilment === "delivery" ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">
                    {deliveryLabel(data.deliveryVatPaisa, data.deliveryVatRateBp)}
                  </dt>
                  <dd className="tabular-nums">
                    <Money value={paisa(data.deliveryFeePaisa)} />
                  </dd>
                </div>
              ) : null}
              {data.pointsValuePaisa > 0 ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Points</dt>
                  <dd className="text-success-strong tabular-nums">
                    −<Money value={paisa(data.pointsValuePaisa)} />
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2 border-t pt-2 text-base font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">
                  <Money value={paisa(data.totalPaisa)} />
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
      <MyOrderProblems order={data} />
      <OrderActions orderId={data.id} status={data.status} number={data.number} />
    </div>
  );
}

/** The customer cancels while the shop has not confirmed, or puts the same items in the cart. */
function OrderActions({
  orderId,
  status,
  number,
}: {
  orderId: string;
  status: OrderStatus;
  number: string;
}) {
  const router = useRouter();
  const store = useStore();
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const cancel = useMutation({
    mutationFn: () => storeApi.cancelOrder(orderId),
    onSuccess: (order) => {
      queryClient.setQueryData(storeKeys.order(orderId), order);
      void queryClient.invalidateQueries({ queryKey: ["store", "my-orders"] });
      setCancelling(false);
      toast.success(`Order ${number} is cancelled`);
    },
    onError: (error) => {
      setCancelling(false);
      toast.error(errorMessage(error));
      void queryClient.invalidateQueries({ queryKey: storeKeys.order(orderId) });
    },
  });
  const reorder = useMutation({
    mutationFn: () => storeApi.reorder(orderId),
    onSuccess: (cart) => {
      store.adoptServerCart(cart);
      router.push("/cart");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        disabled={reorder.isPending}
        aria-busy={reorder.isPending}
        onClick={() => reorder.mutate()}
      >
        <RotateCcw aria-hidden />
        Order again
      </Button>
      {status === "placed" ? (
        <Button variant="outline" onClick={() => setCancelling(true)}>
          <XCircle aria-hidden />
          Cancel order
        </Button>
      ) : null}
      <Button asChild variant="outline">
        <Link href={`/my-account/requests/new?orderId=${orderId}`}>
          <LifeBuoy aria-hidden />
          Get help with this order
        </Link>
      </Button>
      <Button asChild variant="ghost">
        <Link href="/">Keep shopping</Link>
      </Button>
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel order ${number}?`}
        description="The shop has not started on it yet. Nothing is charged."
        confirmLabel="Cancel the order"
        destructive
        pending={cancel.isPending}
        onConfirm={() => cancel.mutate()}
      />
    </div>
  );
}
