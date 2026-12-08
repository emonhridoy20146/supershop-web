"use client";

import {
  ORDER_STATUS_LABELS,
  paisa,
  RIDER_TRIP_STATUS_LABELS,
  RIDER_TRIP_STATUSES,
  uuidv7,
  type OrderDto,
  type OrderRiderDto,
  type RiderTripDto,
  type RiderTripStopDto,
  type RiderTripSuggestionDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Bike, MapPinned, Navigation, Plus, Route, ScanLine, Shuffle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { addressText } from "@/features/orders/api";
import { distanceText } from "@/features/orders/route-model";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  batchTitle,
  mismatchOf,
  NEW_TRIP,
  planBody,
  planProblems,
  scanCheck,
  scanCodes,
  suggestedOrderIds,
  toggleOrder,
  tripHref,
  TRIP_STATUS_TONES,
  TRIPS,
  type ScanCheck,
} from "./model";

/** ONL-28 (D-209): rider trips — several delivery orders out together in an optimised order. */

const CANDIDATE_PAGE = 100;
const SCAN_MISMATCH = "RIDER_TRIP_SCAN_MISMATCH";

export const tripKeys = {
  all: ["rider-trips"] as const,
  list: (query: object) => ["rider-trips", "list", query] as const,
  detail: (id: string) => ["rider-trips", "detail", id] as const,
  mine: ["rider-trips", "mine"] as const,
  suggestions: (branchId: string) => ["rider-trips", "suggestions", branchId] as const,
};

const crumbs = [{ label: "Online orders", href: "/online-orders" }];

function useTripMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body?: unknown }) =>
      api.post<RiderTripDto>(input.path, input.body ?? {}),
    onSuccess: (trip) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: tripKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["dark-store"] }),
        queryClient.setQueryData(tripKeys.detail(trip.id), trip),
      ]),
  });
}

function TripStatus({ status }: { status: RiderTripDto["status"] }) {
  return <Badge tone={TRIP_STATUS_TONES[status]}>{RIDER_TRIP_STATUS_LABELS[status]}</Badge>;
}

function distanceOrDash(metres: number | null): string {
  return metres === null ? "—" : distanceText(metres);
}

const columns: ColumnDef<RiderTripDto>[] = [
  {
    id: "number",
    header: "Trip",
    cell: ({ row }) => (
      <Link href={tripHref(row.original.id)} className="font-mono font-medium hover:underline">
        {row.original.number}
      </Link>
    ),
    meta: { label: "Trip", sortField: "createdAt", csv: (trip) => trip.number },
  },
  {
    id: "rider",
    header: "Rider",
    cell: ({ row }) => row.original.rider.name,
    meta: { label: "Rider", csv: (trip) => trip.rider.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <TripStatus status={row.original.status} />,
    meta: { label: "Status", csv: (trip) => RIDER_TRIP_STATUS_LABELS[trip.status] },
  },
  {
    id: "stops",
    header: "Stops",
    cell: ({ row }) => <span className="tabular-nums">{row.original.stops.length}</span>,
    meta: { label: "Stops", csv: (trip) => trip.stops.length },
  },
  {
    id: "distance",
    header: "Distance",
    cell: ({ row }) => distanceOrDash(row.original.totalM),
    meta: { label: "Distance", lowPriority: true, csv: (trip) => trip.totalM },
  },
  {
    id: "cod",
    header: "Cash to collect",
    cell: ({ row }) => <Money value={paisa(row.original.codDuePaisa)} />,
    meta: { label: "Cash to collect", csv: (trip) => trip.codDuePaisa },
  },
  {
    id: "created",
    header: "Planned",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "Planned", lowPriority: true, csv: (trip) => trip.createdAt },
  },
];

/** `/online-orders/trips`: every trip of the active branch, newest first. */
export function TripsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<RiderTripDto>({
    screen: "online-orders.trips",
    path: "/rider-trips",
    queryKey: (query) => tripKeys.list(query),
    sort: "-createdAt",
    filters: { status: "" },
    fixedQuery: activeBranch ? { branchId: activeBranch.id } : undefined,
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Rider trips"
        description="Several delivery orders out together, visited in the shortest order. Scan every bag before the rider leaves."
        breadcrumbs={[...crumbs, { label: "Rider trips" }]}
        primaryAction={
          can("order.assign") ? (
            <Button onClick={() => router.push(NEW_TRIP)}>
              <Plus aria-hidden />
              Plan a trip
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(trip) => trip.id}
        onOpen={(trip) => router.push(tripHref(trip.id))}
        caption="Rider trips"
        exportName="rider-trips"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search trip number or rider",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...RIDER_TRIP_STATUSES.map((status) => ({
                    value: status,
                    label: RIDER_TRIP_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(trip) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{trip.number}</span>
              <TripStatus status={trip.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {trip.rider.name} · {trip.stops.length} stop{trip.stops.length === 1 ? "" : "s"} ·{" "}
              {distanceOrDash(trip.totalM)}
            </span>
            <span className="text-sm">
              Cash to collect <Money value={paisa(trip.codDuePaisa)} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Route}
            title={screen.filtered ? "No trips match" : "No rider trips yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Plan a trip to send several packed orders out with one rider."
            }
          />
        }
      />
    </>
  );
}

/** One order to tick when planning a trip. */
function CandidateRow({
  order,
  checked,
  onChange,
}: {
  order: OrderDto;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = `trip-order-${order.id}`;
  return (
    <li className="flex items-start gap-3 px-6 py-3">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        aria-label={`Add ${order.number}`}
      />
      <label htmlFor={id} className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <span className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-mono font-medium">{order.number}</span>
          <Money value={paisa(order.totalPaisa)} />
        </span>
        <span>{order.contactName}</span>
        <span className="break-words text-muted-foreground">
          {addressText(order.address) ?? "No address"}
        </span>
      </label>
    </li>
  );
}

/** `/online-orders/trips/new`: rider, then the orders, from the suggested batches. */
export function PlanTripPage() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const branchId = activeBranch?.id ?? null;
  const [tripId] = useState(() => uuidv7());
  const [riderId, setRiderId] = useState("");
  const [orderIds, setOrderIds] = useState<readonly string[]>([]);
  const [tried, setTried] = useState(false);
  const riders = useQuery({
    queryKey: ["orders", "riders", branchId],
    queryFn: () =>
      api.get<OrderRiderDto[]>("/orders/riders", { query: { branchId: branchId ?? "" } }),
    enabled: branchId !== null,
  });
  const suggestion = useQuery({
    queryKey: tripKeys.suggestions(branchId ?? ""),
    queryFn: () =>
      api.get<RiderTripSuggestionDto>("/rider-trips/suggestions", {
        query: { branchId: branchId ?? "" },
      }),
    enabled: branchId !== null,
  });
  const candidates = useQuery({
    queryKey: ["orders", "trip-candidates", branchId],
    queryFn: () =>
      api.list<OrderDto>("/orders", {
        query: {
          branchId: branchId ?? "",
          fulfilment: "delivery",
          status: "packed",
          pageSize: CANDIDATE_PAGE,
          sort: "slotDate",
        },
      }),
    enabled: branchId !== null,
  });
  const create = useTripMutation();
  const header = (
    <PageHeader
      title="Plan a trip"
      description="Choose the rider and the packed orders to go out together. The stops are put in the shortest order."
      breadcrumbs={[...crumbs, { label: "Rider trips", href: TRIPS }, { label: "Plan a trip" }]}
    />
  );
  if (!branchId)
    return (
      <>
        {header}
        <EmptyState
          icon={Route}
          title="Choose a branch"
          description="A trip leaves from one branch. Pick the branch at the top of the screen."
        />
      </>
    );
  if (suggestion.isPending || candidates.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={4} />
      </>
    );
  if (suggestion.isError || candidates.isError)
    return (
      <>
        {header}
        <ErrorState
          error={suggestion.error ?? candidates.error}
          onRetry={() => void Promise.all([suggestion.refetch(), candidates.refetch()])}
        />
      </>
    );
  const maxStops = suggestion.data.maxStops;
  const free = new Set(suggestedOrderIds(suggestion.data));
  const byId = new Map(
    candidates.data.data.filter((order) => free.has(order.id)).map((order) => [order.id, order]),
  );
  const problems = planProblems({ riderId, orderIds }, maxStops);
  const shown = tried ? problems : {};
  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0 || !branchId) return;
    create.mutate(
      { path: "/rider-trips", body: planBody(tripId, branchId, { riderId, orderIds }) },
      {
        onSuccess: (trip) => {
          toast.success(`Trip ${trip.number} planned for ${trip.rider.name}`);
          router.push(tripHref(trip.id));
        },
      },
    );
  };
  return (
    <>
      {header}
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Card>
          <CardContent className="flex flex-col gap-4 pt-4 sm:pt-6">
            <Field id="trip-rider" label="Rider" required error={shown.rider}>
              <SelectControl
                id="trip-rider"
                value={riderId}
                onChange={setRiderId}
                placeholder={riders.isPending ? "Loading…" : "Choose a rider"}
                options={(riders.data ?? []).map((rider) => ({
                  value: rider.id,
                  label:
                    rider.outForDelivery > 0
                      ? `${rider.name} (${rider.outForDelivery} out now)`
                      : rider.name,
                }))}
                disabled={riders.isPending}
                invalid={Boolean(shown.rider)}
              />
            </Field>
            {riders.isError ? (
              <Alert tone="destructive" title="Could not load the riders">
                {errorMessage(riders.error)}
              </Alert>
            ) : null}
          </CardContent>
        </Card>
        {suggestion.data.batches.length === 0 ? (
          <EmptyState
            icon={Bike}
            title="No packed orders waiting"
            description="Packed home-delivery orders not on a trip appear here, grouped by zone and slot."
          />
        ) : (
          suggestion.data.batches.map((batch) => {
            const title = batchTitle(batch, formatDate);
            const orders = batch.orderIds.flatMap((id) => byId.get(id) ?? []);
            return (
              <Card
                key={`${batch.zone?.id ?? "none"}-${batch.slotDate ?? "now"}-${batch.orderIds[0] ?? ""}`}
              >
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-col gap-1">
                    <CardTitle className="text-base">{title}</CardTitle>
                    <CardDescription>
                      {batch.orderIds.length} order{batch.orderIds.length === 1 ? "" : "s"} ·{" "}
                      {batch.totalM === null ? "not pinned on the map" : distanceText(batch.totalM)}
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setOrderIds([...batch.orderIds])}
                  >
                    Take this batch
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  <ul className="divide-y border-t" aria-label={`Orders in ${title}`}>
                    {orders.map((order) => (
                      <CandidateRow
                        key={order.id}
                        order={order}
                        checked={orderIds.includes(order.id)}
                        onChange={(on) => setOrderIds((ids) => toggleOrder(ids, order.id, on))}
                      />
                    ))}
                  </ul>
                </CardContent>
              </Card>
            );
          })
        )}
        {shown.orders ? (
          <p role="alert" className="text-sm text-destructive">
            {shown.orders}
          </p>
        ) : null}
        <FormError message={create.isError ? errorMessage(create.error) : null} />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-sm text-muted-foreground">
            {orderIds.length} of at most {maxStops} orders
          </span>
          <Button type="button" variant="outline" onClick={() => router.push(TRIPS)}>
            Cancel
          </Button>
          <Button type="submit" disabled={create.isPending} aria-busy={create.isPending}>
            <Route aria-hidden />
            Plan the trip
          </Button>
        </div>
      </form>
    </>
  );
}

function StopRow({ stop, linked = true }: { stop: RiderTripStopDto; linked?: boolean }) {
  const address = addressText(stop.order.address);
  return (
    <li className="flex flex-col gap-1 px-6 py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-baseline gap-2">
          <Badge tone="neutral">{stop.position}</Badge>
          {linked ? (
            <Link
              href={`/online-orders/${stop.order.id}`}
              className="font-mono font-medium hover:underline"
            >
              {stop.order.number}
            </Link>
          ) : (
            <span className="font-mono font-medium">{stop.order.number}</span>
          )}
          <span className="text-muted-foreground">{ORDER_STATUS_LABELS[stop.order.status]}</span>
        </span>
        <span className="flex items-baseline gap-2">
          {stop.order.codDuePaisa > 0 ? (
            <>
              Collect <Money value={paisa(stop.order.codDuePaisa)} />
            </>
          ) : (
            <span className="text-muted-foreground">Paid</span>
          )}
        </span>
      </div>
      <span>{stop.order.contactName}</span>
      <span className="break-words text-muted-foreground">{address ?? "No address"}</span>
      <span className="flex flex-wrap gap-x-3 text-muted-foreground">
        <span>
          {stop.legM === null ? "Not pinned" : `${distanceText(stop.legM)} from the last stop`}
        </span>
        {stop.order.bay ? <span>Bay {stop.order.bay}</span> : null}
      </span>
    </li>
  );
}

/** The handover: scan every bag of the trip; it goes out only when all match. */
function HandoverCard({ trip }: { trip: RiderTripDto }) {
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const handover = useTripMutation();
  const codes = scanCodes(text);
  const local = scanCheck(trip, codes);
  const fromApi =
    handover.error instanceof ApiError && handover.error.rule === SCAN_MISMATCH
      ? mismatchOf(handover.error.details)
      : null;
  const check: ScanCheck = fromApi ?? local;
  const ready = codes.length > 0 && local.missing.length === 0 && local.unknown.length === 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Hand over to {trip.rider.name}</CardTitle>
        <CardDescription>
          Scan the label on every bag. The trip goes out only when every order is scanned.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!ready) return;
            handover.mutate(
              {
                path: `/rider-trips/${encodeURIComponent(trip.id)}/handover`,
                body: { scanned: codes },
              },
              {
                onSuccess: (next) =>
                  toast.success(`Trip ${next.number} is out with ${next.rider.name}`),
              },
            );
          }}
        >
          <Field
            id="trip-scan"
            label="Scanned bags"
            hint="Scan each bag, or type the order numbers one per line."
          >
            <Textarea
              id="trip-scan"
              value={text}
              rows={3}
              className="font-mono"
              onChange={(event) => setText(event.target.value)}
            />
          </Field>
          <p className="text-sm" aria-live="polite">
            {codes.length - check.unknown.length} of {codes.length + check.missing.length} bags
            scanned
          </p>
          {tried && check.missing.length > 0 ? (
            <Alert tone="warning" title="Not scanned yet">
              {check.missing.join(", ")}
            </Alert>
          ) : null}
          {check.unknown.length > 0 ? (
            <Alert tone="destructive" title="Not on this trip">
              {check.unknown.join(", ")}
            </Alert>
          ) : null}
          <FormError message={handover.isError && !fromApi ? errorMessage(handover.error) : null} />
          <div className="flex justify-end">
            <Button type="submit" disabled={handover.isPending} aria-busy={handover.isPending}>
              <ScanLine aria-hidden />
              Hand over the trip
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function CancelTripDialog({ trip, onClose }: { trip: RiderTripDto; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const cancel = useTripMutation();
  const problem = reason.trim() ? undefined : "Say why the trip is cancelled";
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (problem) return;
            cancel.mutate(
              {
                path: `/rider-trips/${encodeURIComponent(trip.id)}/cancel`,
                body: { reason: reason.trim() },
              },
              {
                onSuccess: () => {
                  toast.success(`Trip ${trip.number} cancelled; its orders can go on another trip`);
                  onClose();
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Cancel trip {trip.number}?</DialogTitle>
            <DialogDescription>
              The orders stay packed and can be planned on another trip.
            </DialogDescription>
          </DialogHeader>
          <Field
            id="trip-cancel-reason"
            label="Reason"
            required
            error={tried ? problem : undefined}
          >
            <Textarea
              id="trip-cancel-reason"
              value={reason}
              rows={2}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <FormError message={cancel.isError ? errorMessage(cancel.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Keep the trip
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={cancel.isPending}
              aria-busy={cancel.isPending}
            >
              Cancel the trip
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TripFacts({ trip }: { trip: RiderTripDto }) {
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Rider", value: trip.rider.name },
    { label: "Branch", value: trip.branch.name },
    { label: "Distance", value: distanceOrDash(trip.totalM) },
    { label: "Cash to collect", value: <Money value={paisa(trip.codDuePaisa)} /> },
    { label: "Planned", value: `${formatDateTime(trip.createdAt)} by ${trip.createdBy.name}` },
  ];
  if (trip.handedOverAt)
    facts.push({
      label: "Handed over",
      value: `${formatDateTime(trip.handedOverAt)} by ${trip.handedOverBy?.name ?? "staff"}`,
    });
  if (trip.completedAt) facts.push({ label: "Completed", value: formatDateTime(trip.completedAt) });
  if (trip.cancelledAt)
    facts.push({
      label: "Cancelled",
      value: `${formatDateTime(trip.cancelledAt)}: ${trip.cancelReason ?? ""}`,
    });
  return (
    <Card>
      <CardContent className="pt-4 sm:pt-6">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** `/online-orders/trips/[id]`: the stops in order, the handover scan, optimise and cancel. */
export function TripPage({ id }: { id: string }) {
  const { can } = useSession();
  const [cancelling, setCancelling] = useState(false);
  const trip = useQuery({
    queryKey: tripKeys.detail(id),
    queryFn: () => api.get<RiderTripDto>(`/rider-trips/${encodeURIComponent(id)}`),
  });
  const optimise = useTripMutation();
  const data = trip.data;
  const planned = data?.status === "planned" && can("order.assign");
  const actions: HeaderAction[] = planned
    ? [
        {
          label: "Re-optimise the stops",
          icon: Shuffle,
          disabled: optimise.isPending,
          onSelect: () =>
            optimise.mutate(
              { path: `/rider-trips/${encodeURIComponent(id)}/optimise` },
              {
                onSuccess: () => toast.success("Stops put in the shortest order"),
                onError: (error) => toast.error(errorMessage(error)),
              },
            ),
        },
        {
          label: "Cancel the trip",
          icon: Ban,
          destructive: true,
          onSelect: () => setCancelling(true),
        },
      ]
    : [];
  const header = (
    <PageHeader
      title={data ? `Trip ${data.number}` : "Trip"}
      breadcrumbs={[
        ...crumbs,
        { label: "Rider trips", href: TRIPS },
        { label: data?.number ?? "Trip" },
      ]}
      meta={data ? <TripStatus status={data.status} /> : undefined}
      primaryAction={
        data?.navigationUrl ? (
          <Button asChild variant="outline">
            <a href={data.navigationUrl} target="_blank" rel="noreferrer">
              <Navigation aria-hidden />
              Route in maps
            </a>
          </Button>
        ) : undefined
      }
      actions={actions}
    />
  );
  if (trip.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={4} />
      </>
    );
  if (trip.isError || !data)
    return (
      <>
        {header}
        <ErrorState error={trip.error} onRetry={() => void trip.refetch()} />
      </>
    );
  return (
    <>
      {header}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          {planned ? <HandoverCard trip={data} /> : null}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Stops</CardTitle>
              <CardDescription>
                In the order the rider visits them, starting from the shop.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {data.stops.length === 0 ? (
                <div className="border-t p-6">
                  <EmptyState
                    icon={MapPinned}
                    title="No stops"
                    description="This trip has no orders."
                  />
                </div>
              ) : (
                <ol className="divide-y border-t" aria-label="Stops in order">
                  {data.stops.map((stop) => (
                    <StopRow key={stop.order.id} stop={stop} />
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
        <TripFacts trip={data} />
      </div>
      {cancelling ? <CancelTripDialog trip={data} onClose={() => setCancelling(false)} /> : null}
    </>
  );
}

/** ONL-28: the rider's live trips on "My deliveries", each with its route in the map app. */
export function MyTrips() {
  const trips = useQuery({
    queryKey: tripKeys.mine,
    queryFn: () => api.get<RiderTripDto[]>("/rider-trips/mine"),
  });
  if (trips.isPending || (trips.isSuccess && trips.data.length === 0)) return null;
  if (trips.isError)
    return (
      <Alert tone="destructive" title="Could not load your trips">
        {errorMessage(trips.error)}
      </Alert>
    );
  return (
    <section aria-label="My trips" className="flex flex-col gap-3">
      {trips.data.map((trip) => (
        <Card key={trip.id}>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2 text-base">
                Trip <span className="font-mono">{trip.number}</span>
                <TripStatus status={trip.status} />
              </CardTitle>
              <CardDescription>
                {trip.stops.length} stop{trip.stops.length === 1 ? "" : "s"} ·{" "}
                {distanceOrDash(trip.totalM)} · collect <Money value={paisa(trip.codDuePaisa)} />
              </CardDescription>
            </div>
            {trip.navigationUrl ? (
              <Button asChild variant="outline">
                <a href={trip.navigationUrl} target="_blank" rel="noreferrer">
                  <Navigation aria-hidden />
                  Route in maps
                </a>
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            <ol className="divide-y border-t" aria-label={`Stops of trip ${trip.number}`}>
              {trip.stops.map((stop) => (
                <StopRow key={stop.order.id} stop={stop} linked={false} />
              ))}
            </ol>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
