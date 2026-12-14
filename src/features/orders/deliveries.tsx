"use client";

import {
  ORDER_RETURN_REASON_LABELS,
  paisa,
  type OrderDto,
  type RiderStopDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Bike,
  HandCoins,
  MapPin,
  Navigation,
  Truck,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { ColdCheckPanel, isColdCheckRefusal } from "@/features/cold-chain/components";
import { errorMessage } from "@/features/settings/common";
import { MyTrips } from "@/features/trips/trips";
import { CustomerPhone } from "./door";
import { api } from "@/lib/api";
import { formatDate, formatEta } from "@/lib/format";
import { addressText, isLate, orderKeys, useOrderStep, whenText } from "./api";
import { OrderStatusBadge } from "./board";
import { DeliverForm, RequestReturnForm } from "./order-page";
import { ORDER_PAYMENT_AT_DOOR } from "./online-payment";
import { RouteHeader, useMyRoute, useSetRoute, useShareLocation } from "./rider-route";
import { distanceText, moveStop, routeStops, sharesLocation } from "./route-model";
import { useBranchLock } from "@/features/handheld/branch-lock";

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

/** ONL-08: a rider's orders on a phone — call, find the address, go out, hand over. */
export function MyDeliveries({ frame = "backoffice" }: { frame?: "backoffice" | "handheld" }) {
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
  useBranchLock(
    delivering || bringingBack
      ? "A delivery is being recorded. Finish or cancel it, then change branch."
      : null,
  );
  // ONL-15: the stops in route order; the phone shares its position while an order is out.
  const route = useMyRoute();
  const setRoute = useSetRoute();
  const open = orders.data?.data ?? [];
  const stops = route.data
    ? routeStops(route.data, open)
    : deliveryOrder(open).map((order) => ({ order, stop: null }));
  const share = useShareLocation(frame === "handheld" && sharesLocation(route.data, open));
  const move = (index: number, delta: number) => {
    const ids = moveStop(
      stops.map((entry) => entry.order.id),
      index,
      delta,
    );
    setRoute.mutate(ids, { onError: (error) => toast.error(errorMessage(error)) });
  };
  return (
    <>
      {frame === "backoffice" ? (
        <PageHeader
          title="My deliveries"
          breadcrumbs={[
            { label: "Online orders", href: "/online-orders" },
            { label: "My deliveries" },
          ]}
          description="Orders given to you to take out. Collect the cash shown and hand it in at the counter."
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Collect the cash shown and hand it in at the counter.
        </p>
      )}
      <MyTrips />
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
        <div className="flex flex-col gap-3">
          {route.data ? (
            <RouteHeader route={route.data} stops={stops.length} share={share} />
          ) : null}
          <ol className="flex flex-col gap-3" aria-label="Stops in order">
            {stops.map(({ order, stop }, index) => (
              <DeliveryCard
                key={order.id}
                order={order}
                stop={stop}
                onDeliver={() => setDelivering(order)}
                onBringBack={() => setBringingBack(order)}
                move={
                  route.data && stops.length > 1
                    ? {
                        up: index > 0 ? () => move(index, -1) : null,
                        down: index < stops.length - 1 ? () => move(index, 1) : null,
                        busy: setRoute.isPending,
                      }
                    : null
                }
              />
            ))}
          </ol>
        </div>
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

/** Moving a stop in the rider's own order; null at an end. */
interface StopMoves {
  readonly up: (() => void) | null;
  readonly down: (() => void) | null;
  readonly busy: boolean;
}

function DeliveryCard({
  order,
  stop,
  move,
  onDeliver,
  onBringBack,
}: {
  order: OrderDto;
  stop: RiderStopDto | null;
  move: StopMoves | null;
  onDeliver: () => void;
  onBringBack: () => void;
}) {
  const step = useOrderStep(order.id);
  const [coldOpen, setColdOpen] = useState(false);
  const address = addressText(order.address);
  return (
    <li>
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <div className="flex items-start justify-between gap-2">
            <span className="flex items-center gap-2">
              {stop ? (
                <span
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                  aria-label={`Stop ${stop.position}`}
                >
                  {stop.position}
                </span>
              ) : null}
              <Link
                href={`/online-orders/${order.id}`}
                className="font-mono font-medium hover:underline"
              >
                {order.number}
              </Link>
            </span>
            <OrderStatusBadge status={order.status} />
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{order.contactName}</span>
            <CustomerPhone order={order} />
            {address ? (
              <span className="flex items-start gap-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                {address}
              </span>
            ) : null}
            {stop ? <StopWay stop={stop} number={order.number} /> : null}
            <span className="text-muted-foreground">
              {whenText(order, formatDate)}
              {order.etaAt ? (
                <span className={isLate(order) ? " text-destructive-strong" : ""}>
                  {" "}
                  · {isLate(order) ? "late, " : ""}by {formatEta(order.etaAt)}
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2 rounded-md bg-muted px-3 py-2">
            <span className="text-sm">{ORDER_PAYMENT_AT_DOOR[order.paymentMethod]}</span>
            {order.paymentMethod === "cod" ? (
              <span className="text-lg font-semibold tabular-nums">
                <Money value={paisa(order.codDuePaisa)} />
              </span>
            ) : null}
          </div>
          {order.status === "packed" ? (
            <ColdCheckPanel
              orderId={order.id}
              branchId={order.branch.id}
              open={coldOpen}
              onOpenChange={setColdOpen}
            />
          ) : null}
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
                      onError: (error) => {
                        if (!isColdCheckRefusal(error)) return toast.error(errorMessage(error));
                        toast.error("Check the cool box before this order leaves");
                        setColdOpen(true);
                      },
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
          {move ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!move.up || move.busy}
                onClick={move.up ?? undefined}
                aria-label={`Move order ${order.number} earlier`}
              >
                <ArrowUp aria-hidden />
                Earlier
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!move.down || move.busy}
                onClick={move.down ?? undefined}
                aria-label={`Move order ${order.number} later`}
              >
                <ArrowDown aria-hidden />
                Later
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </li>
  );
}

/** ONL-15: how far from the previous stop, and directions in the phone's map app. */
function StopWay({ stop, number }: { stop: RiderStopDto; number: string }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {stop.legM !== null ? (
        <span className="text-muted-foreground">
          {distanceText(stop.legM)} from {stop.position === 1 ? "the shop" : "the stop before"}
        </span>
      ) : null}
      <a
        href={stop.navigationUrl}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-1 text-primary hover:underline"
        aria-label={`Directions to order ${number}`}
      >
        <Navigation className="size-4" aria-hidden />
        Directions
      </a>
    </span>
  );
}
