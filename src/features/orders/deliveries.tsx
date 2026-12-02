"use client";

import {
  addPaisa,
  formatBdPhone,
  ORDER_RETURN_REASON_LABELS,
  paisa,
  uuidv7,
  type CodHeldDto,
  type CodSettlementDto,
  type OrderDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bike, HandCoins, MapPin, Phone, Truck, Undo2, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { addressText, isLate, orderKeys, useOrderStep, whenText } from "./api";
import { OrderStatusBadge } from "./board";
import { DeliverForm, RequestReturnForm } from "./order-page";

/** Cash a rider still holds for delivered cash-on-delivery orders. */
export type CodHeldRow = CodHeldDto;

/** The orders a rider has, the ones to take out first. */
export function deliveryOrder(orders: readonly OrderDto[]): OrderDto[] {
  const rank = (order: OrderDto) => (order.status === "out_for_delivery" ? 0 : 1);
  return [...orders].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.slotDate ?? "9999").localeCompare(b.slotDate ?? "9999") ||
      (a.slot?.startTime ?? "").localeCompare(b.slot?.startTime ?? ""),
  );
}

/** The cash in the chosen rows. */
export function heldTotal(rows: readonly CodHeldRow[], chosen: ReadonlySet<string>): number {
  return addPaisa(
    paisa(0),
    ...rows.filter((row) => chosen.has(row.orderId)).map((row) => paisa(row.codCollectedPaisa)),
  );
}

/** ONL-08: a rider's orders on a phone — call, find the address, go out, hand over. */
export function MyDeliveries() {
  const { me } = useSession();
  const orders = useQuery({
    queryKey: orderKeys.list({ mine: me.user.id }),
    queryFn: () =>
      api.list<OrderDto>("/orders", {
        query: { assignedTo: me.user.id, status: "open", pageSize: 100, sort: "slotDate" },
      }),
    refetchInterval: 30_000,
  });
  const [delivering, setDelivering] = useState<OrderDto | null>(null);
  const [bringingBack, setBringingBack] = useState<OrderDto | null>(null);
  return (
    <>
      <PageHeader
        title="My deliveries"
        breadcrumbs={[
          { label: "Online orders", href: "/online-orders" },
          { label: "My deliveries" },
        ]}
        description="Orders given to you to take out. Collect the cash shown and hand it in at the counter."
      />
      {orders.isPending ? (
        <PageSkeleton rows={4} />
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
      ) : orders.data.data.length === 0 ? (
        <EmptyState
          icon={Bike}
          title="Nothing to deliver"
          description="When an order is given to you it appears here."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {deliveryOrder(orders.data.data).map((order) => (
            <DeliveryCard
              key={order.id}
              order={order}
              onDeliver={() => setDelivering(order)}
              onBringBack={() => setBringingBack(order)}
            />
          ))}
        </ul>
      )}
      <Dialog
        open={delivering !== null}
        onOpenChange={(open) => (open ? null : setDelivering(null))}
      >
        <DialogContent>
          {delivering ? (
            <DeliverForm
              key={delivering.id}
              order={delivering}
              onDone={() => setDelivering(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog
        open={bringingBack !== null}
        onOpenChange={(open) => (open ? null : setBringingBack(null))}
      >
        <DialogContent>
          {bringingBack ? (
            <RequestReturnForm
              key={bringingBack.id}
              order={bringingBack}
              onDone={() => setBringingBack(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DeliveryCard({
  order,
  onDeliver,
  onBringBack,
}: {
  order: OrderDto;
  onDeliver: () => void;
  onBringBack: () => void;
}) {
  const step = useOrderStep(order.id);
  const address = addressText(order.address);
  return (
    <li>
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/online-orders/${order.id}`}
              className="font-mono font-medium hover:underline"
            >
              {order.number}
            </Link>
            <OrderStatusBadge status={order.status} />
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{order.contactName}</span>
            <a
              href={`tel:${order.contactPhone}`}
              className="flex items-center gap-2 text-primary hover:underline"
            >
              <Phone className="size-4" aria-hidden />
              {formatBdPhone(order.contactPhone)}
            </a>
            {address ? (
              <span className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                {address}
              </span>
            ) : null}
            <span className="text-muted-foreground">
              {whenText(order, formatDate)}
              {order.etaAt ? (
                <span className={isLate(order) ? " text-destructive-strong" : ""}>
                  {" "}
                  · {isLate(order) ? "late, " : ""}by {formatDateTime(order.etaAt)}
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted px-3 py-2">
            <span className="text-sm">
              {order.paymentMethod === "cod" ? "Cash to collect" : "On credit: collect nothing"}
            </span>
            {order.paymentMethod === "cod" ? (
              <span className="text-lg font-semibold tabular-nums">
                <Money value={paisa(order.codDuePaisa)} />
              </span>
            ) : null}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {order.status === "packed" ? (
              <Button
                size="lg"
                disabled={step.isPending}
                aria-busy={step.isPending}
                onClick={() =>
                  step.mutate(
                    { step: "dispatch" },
                    {
                      onSuccess: () => toast.success(`Order ${order.number} is on its way`),
                      onError: (error) => toast.error(errorMessage(error)),
                    },
                  )
                }
              >
                <Truck aria-hidden />
                Leaving now
              </Button>
            ) : (
              <Button size="lg" onClick={onDeliver}>
                <HandCoins aria-hidden />
                Delivered
              </Button>
            )}
            {order.status === "out_for_delivery" ? (
              order.returnRequest ? (
                <p className="self-center text-sm text-muted-foreground">
                  Asked to bring back: {ORDER_RETURN_REASON_LABELS[order.returnRequest.reason]}
                </p>
              ) : (
                <Button size="lg" variant="outline" onClick={onBringBack}>
                  <Undo2 aria-hidden />
                  Can&apos;t deliver
                </Button>
              )
            ) : null}
          </div>
        </CardContent>
      </Card>
    </li>
  );
}

/** ONL-08: riders' cash put into the cashier's open drawer, a batch of orders at a time. */
export function CodHandIn() {
  const { activeBranch } = useSession();
  const queryClient = useQueryClient();
  const held = useQuery({
    queryKey: orderKeys.codHeld({ branch: activeBranch?.id ?? null }),
    queryFn: () =>
      api.get<CodHeldRow[]>("/orders/cod-held", {
        query: { branchId: activeBranch?.id ?? undefined },
      }),
  });
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [settlementId, setSettlementId] = useState(() => uuidv7());
  const settle = useMutation({
    mutationFn: () =>
      api.post<CodSettlementDto>("/orders/cod-settlements", {
        id: settlementId,
        orderIds: [...chosen],
      }),
    onSuccess: (result) => {
      toast.success(
        `${result.orders.length} order${result.orders.length === 1 ? "" : "s"} handed in`,
      );
      setChosen(new Set());
      setSettlementId(uuidv7());
      return queryClient.invalidateQueries({ queryKey: orderKeys.all });
    },
    onError: () => setSettlementId(uuidv7()),
  });
  const rows = held.data ?? [];
  const total = heldTotal(rows, chosen);
  const toggle = (id: string, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <>
      <PageHeader
        title="Cash from riders"
        breadcrumbs={[
          { label: "Online orders", href: "/online-orders" },
          { label: "Cash from riders" },
        ]}
        description="Cash on delivery still held by riders. Count it, tick the orders and put it in your open drawer."
      />
      {held.isPending ? (
        <PageSkeleton rows={4} />
      ) : held.isError ? (
        <ErrorState error={held.error} onRetry={() => void held.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No cash to hand in"
          description="Cash collected at the door shows here until it is put in a drawer."
        />
      ) : (
        <div className="flex flex-col gap-4">
          <Card>
            <CardContent className="p-0">
              <ul className="divide-y">
                {rows.map((row) => (
                  <li key={row.orderId}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-accent sm:px-6">
                      <Checkbox
                        checked={chosen.has(row.orderId)}
                        onCheckedChange={(value) => toggle(row.orderId, value === true)}
                        aria-label={`Hand in order ${row.number}`}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-mono text-sm font-medium">{row.number}</span>
                        <span className="text-xs text-muted-foreground">
                          {row.assignedTo?.name ?? "No rider"}
                          {row.deliveredAt ? ` · ${formatDateTime(row.deliveredAt)}` : ""}
                        </span>
                      </span>
                      <span className="font-semibold tabular-nums">
                        <Money value={paisa(row.codCollectedPaisa)} />
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Button
              variant="outline"
              onClick={() =>
                setChosen(
                  chosen.size === rows.length ? new Set() : new Set(rows.map((row) => row.orderId)),
                )
              }
            >
              {chosen.size === rows.length ? "Untick all" : "Tick all"}
            </Button>
            <Button
              size="lg"
              disabled={chosen.size === 0 || settle.isPending}
              aria-busy={settle.isPending}
              onClick={() => settle.mutate()}
            >
              <Wallet aria-hidden />
              Put <Money value={paisa(total)} /> in my drawer
            </Button>
          </div>
          {settle.error ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {errorMessage(settle.error)}
            </p>
          ) : null}
        </div>
      )}
    </>
  );
}
