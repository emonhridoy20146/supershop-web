"use client";

import {
  addPaisa,
  formatBdPhone,
  formatBDT,
  ORDER_RETURN_REASON_LABELS,
  paisa,
  subtractPaisa,
  uuidv7,
  type CodHeldDto,
  type CodSettlementDto,
  type OrderDto,
  type Paisa,
  type RiderStopDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Bike,
  ClipboardList,
  HandCoins,
  MapPin,
  Navigation,
  Phone,
  Truck,
  Undo2,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { ColdCheckPanel, isColdCheckRefusal } from "@/features/cold-chain/components";
import { errorMessage } from "@/features/settings/common";
import { MyTrips } from "@/features/trips/trips";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatEta } from "@/lib/format";
import { addressText, isLate, orderKeys, useOrderStep, whenText } from "./api";
import { OrderStatusBadge } from "./board";
import { DeliverForm, RequestReturnForm } from "./order-page";
import { ORDER_PAYMENT_AT_DOOR } from "./online-payment";
import { RouteHeader, useMyRoute, useSetRoute, useShareLocation } from "./rider-route";
import { distanceText, moveStop, routeStops, sharesLocation } from "./route-model";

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

/** ONL-32: the held cash by rider; a hand-in is one rider's cash. */
export interface RiderCash {
  readonly key: string;
  readonly name: string;
  readonly rows: readonly CodHeldRow[];
  readonly totalPaisa: number;
}

export function cashByRider(rows: readonly CodHeldRow[]): RiderCash[] {
  const groups = new Map<string, { name: string; rows: CodHeldRow[] }>();
  for (const row of rows) {
    const key = row.assignedTo?.id ?? "none";
    const group = groups.get(key) ?? { name: row.assignedTo?.name ?? "No rider", rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      name: group.name,
      rows: group.rows,
      totalPaisa: heldTotal(group.rows, new Set(group.rows.map((row) => row.orderId))),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Counted − expected, in words: "Short ৳20.00", "Over ৳5.00" or "Exact". */
export function varianceText(variancePaisa: number): string {
  if (variancePaisa === 0) return "Exact";
  return variancePaisa < 0
    ? `Short ${formatBDT(paisa(-variancePaisa))}`
    : `Over ${formatBDT(paisa(variancePaisa))}`;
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

/** ONL-08: riders' cash put into the cashier's open drawer, a batch of orders at a time. */
export function CodHandIn() {
  const { activeBranch, can } = useSession();
  const queryClient = useQueryClient();
  const held = useQuery({
    queryKey: orderKeys.codHeld({ branch: activeBranch?.id ?? null }),
    queryFn: () =>
      api.get<CodHeldRow[]>("/orders/cod-held", {
        query: { branchId: activeBranch?.id ?? undefined },
      }),
  });
  const [rider, setRider] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [counted, setCounted] = useState<Paisa | null>(null);
  const [settlementId, setSettlementId] = useState(() => uuidv7());
  const [last, setLast] = useState<CodSettlementDto | null>(null);
  const groups = cashByRider(held.data ?? []);
  const group = groups.find((entry) => entry.key === rider) ?? null;
  const total = group ? heldTotal(group.rows, chosen) : 0;
  const variance = counted === null ? 0 : subtractPaisa(counted, paisa(total));
  const settle = useMutation({
    mutationFn: () =>
      api.post<CodSettlementDto>("/orders/cod-settlements", {
        id: settlementId,
        orderIds: [...chosen],
        ...(counted !== null ? { countedPaisa: counted } : {}),
      }),
    onSuccess: (result) => {
      toast.success(
        `${result.orders.length} order${result.orders.length === 1 ? "" : "s"} handed in`,
      );
      setLast(result);
      setChosen(new Set());
      setCounted(null);
      setRider(null);
      setSettlementId(uuidv7());
      return queryClient.invalidateQueries({ queryKey: orderKeys.all });
    },
    onError: () => setSettlementId(uuidv7()),
  });
  const choose = (key: string, rows: readonly CodHeldRow[]) => {
    setRider(key);
    setChosen(new Set(rows.map((row) => row.orderId)));
    setCounted(null);
  };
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
        description="Cash on delivery still held by riders. Take one rider's cash at a time, count it and put it in your open drawer."
        primaryAction={
          can("order.manage") || can("report.cashier") ? (
            <Button variant="outline" asChild>
              <Link href="/online-orders/cod-deposits">
                <ClipboardList aria-hidden />
                Hand-ins and differences
              </Link>
            </Button>
          ) : undefined
        }
      />
      {last ? (
        <Alert
          tone={last.variancePaisa ? "warning" : "success"}
          title={`Handed in for ${last.rider?.name ?? "the rider"}`}
        >
          Expected <Money value={paisa(last.totalPaisa)} />, counted{" "}
          <Money value={paisa(last.countedPaisa ?? last.totalPaisa)} />:{" "}
          {varianceText(last.variancePaisa ?? 0)}
          {last.variancePaisa ? ". The difference is recorded and managers are told." : "."}
        </Alert>
      ) : null}
      {held.isPending ? (
        <PageSkeleton rows={4} />
      ) : held.isError ? (
        <ErrorState error={held.error} onRetry={() => void held.refetch()} />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No cash to hand in"
          description="Cash collected at the door shows here until it is put in a drawer."
        />
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((entry) => {
            const open = entry.key === rider;
            return (
              <Card key={entry.key}>
                <CardContent className="flex flex-col gap-3 p-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6">
                    <span className="flex flex-col">
                      <span className="font-medium">{entry.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {entry.rows.length} order{entry.rows.length === 1 ? "" : "s"} ·{" "}
                        <Money value={paisa(entry.totalPaisa)} /> held
                      </span>
                    </span>
                    {open ? null : (
                      <Button variant="outline" onClick={() => choose(entry.key, entry.rows)}>
                        <Wallet aria-hidden />
                        Take {entry.name}&apos;s cash
                      </Button>
                    )}
                  </div>
                  {open ? (
                    <>
                      <ul className="divide-y border-t">
                        {entry.rows.map((row) => (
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
                                  {row.deliveredAt ? formatDateTime(row.deliveredAt) : "Delivered"}
                                </span>
                              </span>
                              <span className="font-semibold tabular-nums">
                                <Money value={paisa(row.codCollectedPaisa)} />
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-col gap-3 border-t px-4 py-4 sm:px-6">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field
                            id="cod-counted"
                            label="Cash counted"
                            hint={
                              counted === null ? (
                                <>
                                  Leave empty if it is exactly <Money value={paisa(total)} />.
                                </>
                              ) : (
                                varianceText(variance)
                              )
                            }
                          >
                            <MoneyInput id="cod-counted" value={counted} onChange={setCounted} />
                          </Field>
                          <dl className="flex flex-col justify-end gap-1 text-sm">
                            <div className="flex justify-between gap-2">
                              <dt className="text-muted-foreground">The orders took</dt>
                              <dd className="tabular-nums">
                                <Money value={paisa(total)} />
                              </dd>
                            </div>
                            {counted !== null && variance !== 0 ? (
                              <div className="flex justify-between gap-2 font-medium">
                                <dt>{variance < 0 ? "Short" : "Over"}</dt>
                                <dd
                                  className={`tabular-nums ${variance < 0 ? "text-destructive-strong" : "text-warning-strong"}`}
                                >
                                  <Money value={paisa(variance < 0 ? -variance : variance)} />
                                </dd>
                              </div>
                            ) : null}
                          </dl>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                          <Button variant="outline" onClick={() => setRider(null)}>
                            Not now
                          </Button>
                          <Button
                            size="lg"
                            disabled={chosen.size === 0 || settle.isPending}
                            aria-busy={settle.isPending}
                            onClick={() => settle.mutate()}
                          >
                            <Wallet aria-hidden />
                            Put <Money value={paisa(counted ?? total)} /> in my drawer
                          </Button>
                        </div>
                        {settle.error ? (
                          <p role="alert" className="text-sm text-destructive-strong">
                            {errorMessage(settle.error)}
                          </p>
                        ) : null}
                      </div>
                    </>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
