"use client";

import {
  ORDER_STATUS_LABELS,
  type PublicOrderTrackingDto,
  type RiderLocationDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Bike, ExternalLink, MapPinned, Phone, Truck } from "lucide-react";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { mapLink } from "@/features/maps/geo";
import { PublicShell } from "@/features/marketing/public-pages";
import { seenAgo } from "@/features/orders/proof";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatEta } from "@/lib/format";
import { trackingInterval } from "./model";
import { OrderProgress, stepIndex, stepLabel } from "./order-page";

const NOT_FOUND = 404;
/** How many attempts a failed load gets before the error shows (a 404 gets none). */
const LOAD_RETRIES = 2;
/** ONL-15: our rider on the way, and where they were last seen when the branch shares it. */
export function RiderPanel({
  rider,
}: {
  rider: { readonly name: string; readonly location: RiderLocationDto | null };
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-4" aria-live="polite">
      <p className="flex items-center gap-2 font-medium">
        <Bike className="size-5 shrink-0" aria-hidden />
        {rider.name} is bringing your order
      </p>
      {rider.location ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span>Last seen {seenAgo(rider.location.at)}.</span>
          <a
            href={mapLink(rider.location)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
          >
            <MapPinned className="size-4" aria-hidden />
            See where on the map
            <ExternalLink className="size-3.5" aria-label="opens Google Maps" />
          </a>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          The rider&apos;s position is not shown right now. We send an SMS when it arrives.
        </p>
      )}
    </div>
  );
}

/** ONL-18: a parcel with a courier, with the courier's own tracking. */
export function CourierPanel({
  courier,
}: {
  courier: NonNullable<PublicOrderTrackingDto["courier"]>;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-4">
      <p className="flex items-center gap-2 font-medium">
        <Truck className="size-5 shrink-0" aria-hidden />
        Sent with {courier.name}
      </p>
      {courier.trackingCode ? (
        <p className="text-sm">
          Tracking code <span className="font-mono">{courier.trackingCode}</span>
        </p>
      ) : null}
      {courier.trackingUrl ? (
        <a
          href={courier.trackingUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Track the parcel with {courier.name}
          <ExternalLink className="size-3.5" aria-label="opens in a new tab" />
        </a>
      ) : null}
    </div>
  );
}

const notFound = (error: unknown) => error instanceof ApiError && error.status === NOT_FOUND;

/** The heading: what is happening now, in the shopper's words. */
function statusTitle(tracking: PublicOrderTrackingDto): string {
  if (stepIndex(tracking.status, tracking.fulfilment) < 0)
    return ORDER_STATUS_LABELS[tracking.status];
  if (tracking.status === "placed") return "Your order is placed";
  return stepLabel(tracking.status, tracking.fulfilment);
}

/** Delivered when, or expected when, or nothing for an order that stopped. */
function WhenLine({ tracking }: { tracking: PublicOrderTrackingDto }) {
  const pickup = tracking.fulfilment === "pickup";
  if (tracking.deliveredAt)
    return (
      <p className="text-sm text-muted-foreground">
        {pickup ? "Collected" : "Delivered"} {formatDateTime(tracking.deliveredAt)}
      </p>
    );
  if (!tracking.etaAt || stepIndex(tracking.status, tracking.fulfilment) < 0) return null;
  return (
    <p className="font-medium">
      {pickup ? "Ready by" : "Expected by"} {formatEta(tracking.etaAt)}
    </p>
  );
}

function TrackingBody({ tracking }: { tracking: PublicOrderTrackingDto }) {
  const stopped = stepIndex(tracking.status, tracking.fulfilment) < 0;
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          {tracking.shop} · {tracking.branch.name} · Order {tracking.orderNumber}
        </p>
        <h1 className="text-2xl font-semibold">{statusTitle(tracking)}</h1>
        <WhenLine tracking={tracking} />
      </div>
      {stopped ? (
        <Alert tone="warning" title={`This order was ${tracking.status}`}>
          Call the shop if you have a question.
        </Alert>
      ) : (
        <OrderProgress status={tracking.status} fulfilment={tracking.fulfilment} />
      )}
      {tracking.rider ? <RiderPanel rider={tracking.rider} /> : null}
      {tracking.courier ? <CourierPanel courier={tracking.courier} /> : null}
      <section aria-labelledby="track-history" className="flex flex-col gap-2">
        <h2 id="track-history" className="text-base font-semibold">
          What happened
        </h2>
        <ol className="flex flex-col gap-1 text-sm" aria-label="Order history">
          {[...tracking.events].reverse().map((event) => (
            <li
              key={`${event.status}-${event.at}`}
              className="flex flex-wrap justify-between gap-2"
            >
              <span>{stepLabel(event.status, tracking.fulfilment)}</span>
              <span className="text-muted-foreground tabular-nums">{formatDateTime(event.at)}</span>
            </li>
          ))}
        </ol>
      </section>
      {tracking.riderCallNumber ? (
        <Button asChild className="self-start">
          <a href={`tel:${tracking.riderCallNumber}`}>
            <Phone aria-hidden />
            Call your rider
          </a>
        </Button>
      ) : null}
      {tracking.branch.phone ? (
        <Button variant="outline" asChild className="self-start">
          <a href={`tel:${tracking.branch.phone}`}>
            <Phone aria-hidden />
            Call {tracking.branch.name}
          </a>
        </Button>
      ) : null}
    </>
  );
}

/**
 * ONL-15, PUBLIC (06 §3, D-172): the signed tracking link in the SMS. No sign-in: the token is
 * the credential, and the page shows only what the customer already knows plus the rider.
 */
export function TrackPage({ token }: { token: string }) {
  const request = useQuery({
    queryKey: ["public-order-tracking", token],
    queryFn: () =>
      api.get<PublicOrderTrackingDto>(`/public/order-tracking/${encodeURIComponent(token)}`, {
        branchId: null,
      }),
    retry: (count, error) => !notFound(error) && count < LOAD_RETRIES,
    refetchInterval: (query) =>
      query.state.data ? trackingInterval(query.state.data.status) : false,
  });
  let body;
  if (request.isPending) body = <PageSkeleton rows={4} />;
  else if (request.isError)
    body = notFound(request.error) ? (
      <EmptyState
        icon={MapPinned}
        as="h1"
        title="This tracking link does not open"
        description="It may have been typed wrongly. Open the link from the SMS again, or call the shop."
      />
    ) : (
      <ErrorState error={request.error} onRetry={() => void request.refetch()} />
    );
  else body = <TrackingBody tracking={request.data} />;
  return <PublicShell>{body}</PublicShell>;
}
