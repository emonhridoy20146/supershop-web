"use client";

import {
  AD_PLACEMENT_LABELS,
  businessDateOf,
  paisa,
  SPONSORED_SLOT_LABELS,
  type AdBookingDto,
} from "@supershop/shared";
import { BarChart3, CalendarCheck, ListVideo, Pencil, ReceiptText } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { DISPLAY_ADS, DISPLAY_PLAYS } from "@/features/display-ads/playlists";
import { errorMessage } from "@/features/settings/common";
import { formatDateTime } from "@/lib/format";
import { useAdBooking, useAdBookingMutation } from "./api";
import { BillDialog, BookingBills } from "./bills";
import { billBlock, hasDelivery } from "./bills-model";
import { AdBookingForm } from "./booking-form";
import { AdBookingStatusBadge } from "./bookings";
import { AdPerformancePanel } from "./performance";
import {
  AD_BOOKINGS,
  adBookingHref,
  branchesText,
  canCancel,
  confirmBlock,
  isDisplayPlacement,
  periodText,
  priceText,
  unitsText,
  unitsWithinBudget,
} from "./model";

/**
 * ADS-01 (D-224): one ad booking — what it shows, where and when, its price; book or cancel.
 * ADS-02 (D-225): its proof of play, and billing the supplier for it.
 */

const CRUMB = { label: "Ad bookings", href: AD_BOOKINGS };
const THUMB_PX = 96;

export function NewAdBookingPage() {
  return (
    <>
      <PageHeader title="New ad booking" breadcrumbs={[CRUMB, { label: "New booking" }]} />
      <AdBookingForm />
    </>
  );
}

function Loading({ id, children }: { id: string; children: (booking: AdBookingDto) => ReactNode }) {
  const query = useAdBooking(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Ad booking" breadcrumbs={[CRUMB]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <>{children(query.data)}</>;
}

export function EditAdBookingPage({ id }: { id: string }) {
  return (
    <Loading id={id}>
      {(booking) => (
        <>
          <PageHeader
            title={`Change ${booking.number}`}
            breadcrumbs={[
              CRUMB,
              { label: booking.number, href: adBookingHref(booking.id) },
              { label: "Change" },
            ]}
          />
          {booking.status === "draft" ? (
            <AdBookingForm key={booking.updatedAt} booking={booking} />
          ) : (
            <Alert tone="info" title="Only a draft can change">
              This booking is {booking.status === "confirmed" ? "booked" : "cancelled"}.{" "}
              <Link href={adBookingHref(booking.id)} className="font-medium underline">
                Open it
              </Link>
            </Alert>
          )}
        </>
      )}
    </Loading>
  );
}

export function AdBookingPage({ id }: { id: string }) {
  return <Loading id={id}>{(booking) => <BookingDocument booking={booking} />}</Loading>;
}

type Pending = "confirm" | "cancel" | "bill" | null;

/** The proof-of-play report for a booked display ad's playlist, over its dates so far. */
function playsHref(booking: AdBookingDto, today: string): string {
  const to = booking.endsOn < today ? booking.endsOn : today;
  return `${DISPLAY_PLAYS}?playlistId=${booking.playlistId ?? ""}&from=${booking.startsOn}&to=${to}`;
}

function BookingDocument({ booking }: { booking: AdBookingDto }) {
  const router = useRouter();
  const { can } = useSession();
  const manage = can("ad_booking.manage");
  const bill = can("ad_booking.bill");
  const display = isDisplayPlacement(booking.placement);
  const mutation = useAdBookingMutation();
  const [pending, setPending] = useState<Pending>(null);
  const [note, setNote] = useState("");
  const [today] = useState(() => businessDateOf(new Date()));
  const block = confirmBlock(booking, today);
  const notBillable = billBlock(booking, today);
  const confirm = () =>
    mutation.mutate(
      {
        method: "post",
        path: `/ad-bookings/${booking.id}/confirm`,
        body: { note: note.trim() === "" ? null : note.trim() },
      },
      {
        onSuccess: (saved) => {
          setPending(null);
          toast.success(`${saved.number} is booked`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const cancel = (reason: string) =>
    mutation.mutate(
      { method: "post", path: `/ad-bookings/${booking.id}/cancel`, body: { reason } },
      {
        onSuccess: (saved) => {
          setPending(null);
          toast.success(`${saved.number} is cancelled`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const bookButton =
    manage && booking.status === "draft" ? (
      <Button
        onClick={() => setPending("confirm")}
        disabled={block !== null}
        title={block ?? undefined}
      >
        <CalendarCheck aria-hidden />
        Book it
      </Button>
    ) : undefined;
  const billButton =
    bill && booking.status !== "draft" ? (
      <Button
        onClick={() => setPending("bill")}
        disabled={notBillable !== null}
        title={notBillable ?? undefined}
      >
        <ReceiptText aria-hidden />
        Bill it
      </Button>
    ) : undefined;
  const actions = [
    ...(manage && booking.status === "draft"
      ? [
          {
            label: "Change",
            icon: Pencil,
            onSelect: () => router.push(`${adBookingHref(booking.id)}/edit`),
          },
        ]
      : []),
    ...(display && booking.playlistId && can("display.manage")
      ? [
          {
            label: "Plays by counter",
            icon: BarChart3,
            onSelect: () => router.push(playsHref(booking, today)),
          },
          {
            label: "Its playlist",
            icon: ListVideo,
            onSelect: () => router.push(`${DISPLAY_ADS}/${booking.playlistId ?? ""}`),
          },
        ]
      : []),
    ...(manage && canCancel(booking)
      ? [{ label: "Cancel booking", destructive: true, onSelect: () => setPending("cancel") }]
      : []),
  ];
  return (
    <>
      <DocumentPage
        title={`${booking.number} · ${booking.name}`}
        breadcrumbs={[CRUMB, { label: booking.number }]}
        status={<AdBookingStatusBadge booking={booking} />}
        facts={[
          { label: "Supplier", value: booking.supplier.name },
          { label: "Placement", value: AD_PLACEMENT_LABELS[booking.placement] },
          { label: "Runs", value: periodText(booking) },
          { label: "At", value: branchesText(booking) },
          { label: "Price", value: priceText(booking) },
        ]}
        primaryAction={bookButton ?? billButton}
        actions={actions}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                <BookingAlert booking={booking} block={block} manage={manage} />
                <Terms booking={booking} />
                {display ? <Creatives booking={booking} /> : <Sponsored booking={booking} />}
              </div>
            ),
          },
          ...(hasDelivery(booking)
            ? [
                {
                  value: "performance",
                  label: "Proof of play",
                  content: (
                    <AdPerformancePanel
                      path={`/ad-bookings/${booking.id}/performance`}
                      booking={booking}
                    />
                  ),
                },
                { value: "bills", label: "Bills", content: <BookingBills booking={booking} /> },
              ]
            : []),
        ]}
        timeline={{ entityType: "ad_booking", entityId: booking.id }}
      />
      <ConfirmDialog
        open={pending === "confirm"}
        onOpenChange={(open) => setPending(open ? "confirm" : null)}
        title={`Book ${booking.number}?`}
        description={
          display
            ? "Its pictures play on the chosen screens between its dates, and it can no longer change. Cancelling stops it."
            : "Its products show as Sponsored in the shop and app between its dates, and it can no longer change. Cancelling stops it."
        }
        confirmLabel="Book it"
        pending={mutation.isPending}
        onConfirm={confirm}
      >
        <Field id="ab-confirm-note" label="Note" hint="Optional, for the booking's history.">
          <Textarea
            id="ab-confirm-note"
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={pending === "cancel"}
        onOpenChange={(open) => setPending(open ? "cancel" : null)}
        title={`Cancel ${booking.number}?`}
        description={
          booking.status === "confirmed"
            ? "It stops at once: its playlist is switched off, or its products stop showing as Sponsored. What it already played or showed stays counted."
            : "The draft is kept, cancelled, for the record."
        }
        confirmLabel="Cancel booking"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={cancel}
      />
      {bill && booking.status !== "draft" ? (
        <BillDialog
          booking={booking}
          open={pending === "bill"}
          onOpenChange={(open) => setPending(open ? "bill" : null)}
        />
      ) : null}
    </>
  );
}

function BookingAlert({
  booking,
  block,
  manage,
}: {
  booking: AdBookingDto;
  block: string | null;
  manage: boolean;
}) {
  if (booking.status === "cancelled")
    return (
      <Alert tone="destructive" title="Cancelled">
        {booking.cancelReason ?? "No reason given"}
        {booking.cancelledAt ? ` (${formatDateTime(booking.cancelledAt)})` : ""}
      </Alert>
    );
  if (booking.status === "draft")
    return (
      <Alert tone={block ? "warning" : "info"} title="Draft">
        {block ??
          (manage
            ? "It shows nowhere until it is booked. Check the pictures or products, then book it."
            : "It shows nowhere until someone who manages ad bookings books it.")}
      </Alert>
    );
  return null;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

function Terms({ booking }: { booking: AdBookingDto }) {
  const budget = unitsWithinBudget(
    booking.pricing,
    paisa(booking.amountPaisa),
    booking.ratePerThousandPaisa === null ? null : paisa(booking.ratePerThousandPaisa),
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Terms</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Booked by">{booking.branch.name}</Detail>
          <Detail label="Price">{priceText(booking)}</Detail>
          {budget === null ? null : (
            <Detail label="The budget pays for">{unitsText(budget, booking.placement)}</Detail>
          )}
          <Detail label="Promised">
            {booking.guaranteedUnits === null
              ? "Nothing promised"
              : unitsText(booking.guaranteedUnits, booking.placement)}
          </Detail>
          <Detail label="Priority">{booking.priority}</Detail>
          <Detail label="Drafted">
            {formatDateTime(booking.createdAt)}
            {booking.createdBy ? ` by ${booking.createdBy.name}` : ""}
          </Detail>
          {booking.confirmedAt ? (
            <Detail label="Booked">
              {formatDateTime(booking.confirmedAt)}
              {booking.confirmedBy ? ` by ${booking.confirmedBy.name}` : ""}
            </Detail>
          ) : null}
          {booking.note ? <Detail label="Note">{booking.note}</Detail> : null}
        </dl>
      </CardContent>
    </Card>
  );
}

function Creatives({ booking }: { booking: AdBookingDto }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pictures</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Pictures">
          {booking.creatives.map((creative, index) => (
            <li key={creative.id} className="flex items-center gap-3 rounded-lg border p-2">
              <span className="grid size-24 shrink-0 place-content-center overflow-hidden rounded-md bg-muted/40">
                <Image
                  src={creative.file.url}
                  alt={creative.title ?? `Picture ${index + 1}`}
                  width={THUMB_PX}
                  height={THUMB_PX}
                  unoptimized
                  className="size-full object-contain"
                />
              </span>
              <span className="flex min-w-0 flex-col text-sm">
                <span className="font-medium break-words">
                  {creative.title ?? `Picture ${index + 1}`}
                </span>
                <span className="text-muted-foreground">{creative.durationSeconds} s</span>
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Sponsored({ booking }: { booking: AdBookingDto }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Sponsored products</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Sponsored products">
          {booking.products.map((product) => (
            <li key={product.id} className="p-2 pl-3 text-sm">
              {product.name}
            </li>
          ))}
        </ul>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Shows on">
            {booking.slots.map((slot) => SPONSORED_SLOT_LABELS[slot]).join(", ")}
          </Detail>
          <Detail label="Search words">
            {booking.keywords.length === 0 ? "None" : booking.keywords.join(", ")}
          </Detail>
        </dl>
      </CardContent>
    </Card>
  );
}
