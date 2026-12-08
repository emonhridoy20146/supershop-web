"use client";

import {
  COURIER_BOOKING_STATUS_LABELS,
  COURIER_PROVIDER_LABELS,
  COURIER_BLOCK_REASON_LABELS,
  COURIER_PROVIDERS,
  COURIER_RISK_LEVEL_LABELS,
  paisa,
  uuidv7,
  type CourierBookingDto,
  type CourierRiskCheckDto,
  type OrderDto,
} from "@supershop/shared";
import { ExternalLink, Printer, RefreshCw, RotateCcw, Truck, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { EmptyState } from "@/components/states";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { DetailList } from "@/features/online-payments/shared-ui";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { downloadLabel, useCourierMutation, useLocationMutation } from "./api";
import { levelsText, locationsHref, placeText } from "./locations-model";
import {
  bookingActions,
  bookingBody,
  bookingProblems,
  collectedShort,
  courierOf,
  emptyBookingForm,
  riskCheckOf,
  riskRecordText,
  RISK_TONES,
  unmappedOf,
  type UnmappedPlace,
  weightText,
  type BookingAction,
  type BookingForm,
  unsafeItemsOf,
  type UnsafeItem,
} from "./model";
import { BookingStatus } from "./shared-ui";

const INSTRUCTIONS_MAX = 500;
const REASON_MAX = 200;

type ParcelOrder = Pick<OrderDto, "id" | "number" | "status" | "courier">;
type BookingOrder = ParcelOrder &
  Pick<OrderDto, "branch" | "contactPhone" | "paymentMethod" | "phoneMasked" | "geocoded">;

/** The parcel moves the user may make now on a courier order. */
export function useParcelActions(order: ParcelOrder): BookingAction[] {
  const { can } = useSession();
  return bookingActions(order.status, order.courier ?? null, (permission) => can(permission));
}

/** INT-03, ONL-18: book the packed order's parcel with a courier. */
export function BookCourierDialog({
  order,
  previous,
  onClose,
}: {
  order: BookingOrder;
  previous: CourierBookingDto | null;
  onClose: () => void;
}) {
  const { can } = useSession();
  const mutation = useCourierMutation<CourierBookingDto>();
  const [risky, setRisky] = useState<CourierRiskCheckDto | null>(null);
  const [unmapped, setUnmapped] = useState<UnmappedPlace | null>(null);
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<BookingForm>(() => ({
    ...emptyBookingForm(previous?.courier ?? ""),
    ...(previous ? { weightKg: weightText(previous.weightGrams).replace(" kg", "") } : {}),
    instructions: previous?.instructions ?? "",
  }));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [unsafe, setUnsafe] = useState<UnsafeItem[]>([]);
  const set = (patch: Partial<BookingForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = bookingProblems(form);
            setProblems(found);
            setFailure(null);
            setUnsafe([]);
            setUnmapped(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              { path: "/couriers/bookings", body: bookingBody(form, id, order.id) },
              {
                onSuccess: (booking) => {
                  if (booking.status === "failed")
                    toast.error(
                      `${COURIER_PROVIDER_LABELS[booking.courier]} did not take the parcel: ${booking.error ?? "no reason given"}`,
                    );
                  else
                    toast.success(
                      `Order ${order.number}: ${COURIER_BOOKING_STATUS_LABELS[booking.status]}`,
                    );
                  onClose();
                },
                onError: (error) => {
                  const rule = error instanceof ApiError ? error.rule : undefined;
                  const details = error instanceof ApiError ? error.details : null;
                  const items = rule === "COURIER_UNSAFE_ITEMS" ? unsafeItemsOf(details) : [];
                  const place =
                    rule === "COURIER_LOCATION_UNMAPPED"
                      ? unmappedOf(details, order.geocoded)
                      : null;
                  const check = rule === "COURIER_RISK_HIGH" ? riskCheckOf(details) : null;
                  setUnsafe(items);
                  setUnmapped(place);
                  if (check) setRisky(check);
                  setProblems(fieldErrorsOf(error));
                  setFailure(items.length > 0 || place || check ? null : errorMessage(error));
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Book a courier for order {order.number}</DialogTitle>
            <DialogDescription>
              The courier collects the parcel from the shop. Any cash still due is collected at the
              door in whole taka and paid to us with the courier&apos;s remittance.
            </DialogDescription>
          </DialogHeader>
          <Field
            id="parcel-courier"
            label="Courier"
            required
            error={problems.courier}
            hint="Only the couriers set for this branch under Operating rules can book."
          >
            <SelectControl
              id="parcel-courier"
              value={form.courier}
              onChange={(value) => set({ courier: courierOf(value) })}
              options={COURIER_PROVIDERS.map((courier) => ({
                value: courier,
                label: COURIER_PROVIDER_LABELS[courier],
              }))}
              placeholder="Choose the courier"
              invalid={Boolean(problems.courier)}
            />
          </Field>
          <Field
            id="parcel-weight"
            label="Weight (kg)"
            required
            error={problems.weightGrams}
            hint="Weigh the packed parcel; couriers charge by weight."
          >
            <Input
              {...describedBy("parcel-weight", problems.weightGrams)}
              value={form.weightKg}
              inputMode="decimal"
              autoComplete="off"
              className="max-w-40 tabular-nums"
              onChange={(event) => set({ weightKg: event.target.value })}
            />
          </Field>
          <Field
            id="parcel-instructions"
            label="Instructions for the rider"
            error={problems.instructions}
          >
            <Textarea
              {...describedBy("parcel-instructions", problems.instructions)}
              value={form.instructions}
              rows={2}
              maxLength={INSTRUCTIONS_MAX}
              placeholder="Fragile, call before coming"
              onChange={(event) => set({ instructions: event.target.value })}
            />
          </Field>
          {unsafe.length > 0 ? (
            <Alert tone="destructive" title="A courier may not carry these items">
              <ul className="list-disc pl-4">
                {unsafe.map((item) => (
                  <li key={item.product}>
                    {item.product}
                    {item.reasons.length > 0
                      ? ` (${item.reasons.map((reason) => COURIER_BLOCK_REASON_LABELS[reason]).join(", ")})`
                      : ""}
                  </li>
                ))}
              </ul>
              <p className="mt-1">
                Deliver the order with the shop&apos;s riders, or take these items off it.
              </p>
            </Alert>
          ) : null}
          {form.courier !== "" && unmapped ? (
            <Alert tone="warning" title="The address is not mapped for this courier">
              {placeText(unmapped)} has no {COURIER_PROVIDER_LABELS[form.courier]}{" "}
              {levelsText(unmapped.missing)} yet.{" "}
              {can("integration.manage") ? (
                <Link
                  href={locationsHref(form.courier, unmapped)}
                  className="font-medium underline underline-offset-2"
                >
                  Map it
                </Link>
              ) : (
                "Ask someone who manages integrations to map it, or choose another courier."
              )}
            </Alert>
          ) : null}
          {order.paymentMethod === "cod" ? (
            <PhoneRecord
              order={order}
              check={risky}
              onChecked={setRisky}
              acceptRisk={form.acceptRisk}
              onAcceptRisk={(acceptRisk) => set({ acceptRisk })}
            />
          ) : null}
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending || (risky?.level === "high" && !form.acceptRisk)}
              aria-busy={mutation.isPending}
            >
              <Truck aria-hidden />
              Book courier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** INT-13: the customer's delivery record with couriers: green, amber or red. */
export function RiskBadge({ check }: { check: CourierRiskCheckDto }) {
  return <Badge tone={RISK_TONES[check.level]}>{COURIER_RISK_LEVEL_LABELS[check.level]}</Badge>;
}

function checkLabel(pending: boolean, checked: boolean): string {
  if (pending) return "Checking…";
  return checked ? "Check again" : "Check the phone";
}

/** A high-risk record: accepted by someone who may, otherwise payment is taken first. */
function RiskDecision({
  acceptRisk,
  onAcceptRisk,
}: {
  acceptRisk: boolean;
  onAcceptRisk: (accept: boolean) => void;
}) {
  const { can } = useSession();
  if (!can("courier.risk.override"))
    return (
      <Alert tone="destructive" title="Take payment first">
        Many of this customer&apos;s parcels were refused. Ask for payment online before booking, or
        ask a manager who may accept the risk.
      </Alert>
    );
  return (
    <label className="flex items-start gap-2">
      <Checkbox
        checked={acceptRisk}
        onCheckedChange={(checked) => onAcceptRisk(checked === true)}
      />
      <span>
        Accept the risk and book the cash-on-delivery parcel anyway (recorded against your name)
      </span>
    </label>
  );
}

/**
 * INT-13 (D-215): before a cash-on-delivery parcel, the customer's phone record with couriers.
 * A high-risk record is booked only by someone with `courier.risk.override` who accepts it.
 */
function PhoneRecord({
  order,
  check,
  onChecked,
  acceptRisk,
  onAcceptRisk,
}: {
  order: BookingOrder;
  check: CourierRiskCheckDto | null;
  onChecked: (check: CourierRiskCheckDto) => void;
  acceptRisk: boolean;
  onAcceptRisk: (accept: boolean) => void;
}) {
  const { can } = useSession();
  const { checkPhone } = useLocationMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const run = (fresh: boolean) => {
    setFailure(null);
    checkPhone.mutate(
      { branchId: order.branch.id, phone: order.contactPhone, fresh },
      { onSuccess: onChecked, onError: (error) => setFailure(errorMessage(error)) },
    );
  };
  const canCheck = !order.phoneMasked && can("courier.book");
  return (
    <section
      aria-labelledby="phone-record"
      className="flex flex-col gap-2 rounded-md border p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="phone-record" className="font-medium">
          Customer&apos;s courier record
        </h3>
        {canCheck ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={checkPhone.isPending}
            onClick={() => run(check !== null)}
          >
            {checkLabel(checkPhone.isPending, check !== null)}
          </Button>
        ) : null}
      </div>
      {check ? (
        <div className="flex flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <RiskBadge check={check} />
            <span>{riskRecordText(check)}</span>
          </span>
          <span className="text-xs text-muted-foreground">
            {check.phone} · checked {formatDateTime(check.checkedAt)}
            {check.cached ? " (a recent check, reused)" : ""}
            {check.note ? ` · ${check.note}` : ""}
          </span>
        </div>
      ) : (
        <p className="text-muted-foreground">
          The cash is collected at the door. The phone is checked with the courier when the parcel
          is booked{canCheck ? "; check it now to see the record first" : ""}.
        </p>
      )}
      {failure ? <p className="text-destructive-strong">{failure}</p> : null}
      {check?.level === "high" ? (
        <RiskDecision acceptRisk={acceptRisk} onAcceptRisk={onAcceptRisk} />
      ) : null}
    </section>
  );
}

/** The courier's steps for the parcel, newest first. */
export function Tracking({ booking }: { booking: CourierBookingDto }) {
  if (booking.events.length === 0)
    return (
      <EmptyState
        icon={Truck}
        title="No tracking yet"
        description="Steps appear as the courier reports them."
      />
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Tracking</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4" aria-label="Parcel tracking">
          {[...booking.events].reverse().map((event, index) => (
            <li key={`${event.status}-${event.at}-${index}`} className="flex gap-3">
              <span
                className={cn(
                  "mt-1 size-2.5 shrink-0 rounded-full",
                  index === 0 ? "bg-primary" : "bg-muted-foreground/40",
                )}
                aria-hidden
              />
              <span className="flex flex-col gap-0.5 text-sm">
                <span className="font-medium">{COURIER_BOOKING_STATUS_LABELS[event.status]}</span>
                <span className="text-muted-foreground">{formatDateTime(event.at)}</span>
                {event.note ? <span>{event.note}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function Collected({ booking }: { booking: CourierBookingDto }) {
  if (booking.collectedPaisa === null) return <>Not reported yet</>;
  const short = collectedShort(booking);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Money value={paisa(booking.collectedPaisa)} />
      {short !== null ? (
        <span className="text-destructive-strong">
          (<Money value={short} /> {short > 0 ? "short" : "over"})
        </span>
      ) : null}
    </span>
  );
}

/** What is known of a booking: the courier's ids, the cash, the parcel and who booked it. */
export function BookingDetails({
  booking,
  showOrder = false,
}: {
  booking: CourierBookingDto;
  showOrder?: boolean;
}) {
  return (
    <DetailList
      rows={[
        ...(showOrder
          ? [
              {
                label: "Order",
                value: (
                  <Link href={`/online-orders/${booking.order.id}`} className="hover:underline">
                    {booking.order.number}
                  </Link>
                ),
              },
            ]
          : []),
        { label: "Courier", value: COURIER_PROVIDER_LABELS[booking.courier] },
        {
          label: "Consignment",
          value: <span className="font-mono">{booking.consignmentId ?? "—"}</span>,
        },
        {
          label: "Tracking code",
          value: booking.trackingUrl ? (
            <a
              href={booking.trackingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono hover:underline"
            >
              {booking.trackingCode ?? "Track"}
              <ExternalLink className="size-3.5" aria-label="opens the courier's page" />
            </a>
          ) : (
            <span className="font-mono">{booking.trackingCode ?? "—"}</span>
          ),
        },
        {
          label: "Cash to collect",
          value: booking.codPaisa > 0 ? <Money value={paisa(booking.codPaisa)} /> : "Nothing, paid",
        },
        { label: "Collected", value: <Collected booking={booking} /> },
        {
          label: "Courier charge",
          value:
            booking.chargePaisa === null ? (
              "Not known yet"
            ) : (
              <Money value={paisa(booking.chargePaisa)} />
            ),
        },
        { label: "Weight", value: weightText(booking.weightGrams) },
        ...(booking.instructions ? [{ label: "Instructions", value: booking.instructions }] : []),
        ...(booking.riskCheck
          ? [
              {
                label: "Phone check",
                value: (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <RiskBadge check={booking.riskCheck} />
                    {riskRecordText(booking.riskCheck)}
                  </span>
                ),
              },
            ]
          : []),
        ...(booking.riskAcceptedBy
          ? [{ label: "Risk accepted by", value: booking.riskAcceptedBy.name }]
          : []),
        {
          label: "Recipient",
          value: (
            <span className="flex flex-col">
              <span>
                {booking.recipient.name} · {booking.recipient.phone}
              </span>
              <span className="text-muted-foreground">
                {booking.recipient.address}
                {booking.recipient.district ? `, ${booking.recipient.district}` : ""}
              </span>
            </span>
          ),
        },
        { label: "Branch", value: booking.branch.name },
        ...(booking.remittanceId
          ? [
              {
                label: "Remittance",
                value: (
                  <Link
                    href={`/couriers/remittances/${booking.remittanceId}`}
                    className="hover:underline"
                  >
                    Open the remittance
                  </Link>
                ),
              },
            ]
          : []),
        {
          label: "Booked",
          value: booking.bookedAt
            ? `${formatDateTime(booking.bookedAt)}${booking.bookedBy ? `, ${booking.bookedBy.name}` : ""}`
            : "—",
        },
        ...(booking.deliveredAt
          ? [{ label: "Delivered", value: formatDateTime(booking.deliveredAt) }]
          : []),
        ...(booking.returnedAt
          ? [{ label: "Returned", value: formatDateTime(booking.returnedAt) }]
          : []),
        ...(booking.cancelledAt
          ? [{ label: "Cancelled", value: formatDateTime(booking.cancelledAt) }]
          : []),
      ]}
    />
  );
}

/**
 * The buttons of a booking: print its label, ask the courier now, cancel it before pickup, or
 * book again after a failure. Shared by the order page and the booking's own page.
 */
export function ParcelButtons({
  order,
  booking,
  actions,
  onBook,
}: {
  order: ParcelOrder;
  booking: CourierBookingDto;
  actions: readonly BookingAction[];
  onBook: () => void;
}) {
  const mutation = useCourierMutation<CourierBookingDto>();
  const [printing, setPrinting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const refresh = () =>
    mutation.mutate(
      { path: `/couriers/bookings/${booking.id}/refresh`, body: {} },
      {
        onSuccess: (next) =>
          toast.success(
            `${COURIER_PROVIDER_LABELS[next.courier]}: ${COURIER_BOOKING_STATUS_LABELS[next.status]}`,
          ),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const print = async () => {
    setPrinting(true);
    try {
      await downloadLabel(booking);
    } catch (error: unknown) {
      toast.error(errorMessage(error));
    } finally {
      setPrinting(false);
    }
  };
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.includes("book-again") ? (
        <Button onClick={onBook}>
          <RotateCcw aria-hidden />
          Book again
        </Button>
      ) : null}
      {actions.includes("label") ? (
        <Button
          variant="outline"
          onClick={() => void print()}
          disabled={printing}
          aria-busy={printing}
        >
          <Printer aria-hidden />
          Print label
        </Button>
      ) : null}
      {actions.includes("refresh") ? (
        <Button
          variant="outline"
          onClick={refresh}
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          <RefreshCw aria-hidden />
          Ask the courier now
        </Button>
      ) : null}
      {actions.includes("cancel") ? (
        <Button variant="outline" onClick={() => setCancelling(true)}>
          <XCircle aria-hidden />
          Cancel booking
        </Button>
      ) : null}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel the courier booking of order ${order.number}?`}
        description={`${COURIER_PROVIDER_LABELS[booking.courier]} is told not to collect the parcel. The order stays packed and can be booked again.`}
        confirmLabel="Cancel booking"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            {
              path: `/couriers/bookings/${booking.id}/cancel`,
              body: { reason: reason.trim().slice(0, REASON_MAX) },
            },
            {
              onSuccess: () => {
                toast.success("Booking cancelled");
                setCancelling(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </div>
  );
}

/** ONL-18: the "Parcel" tab of a courier order: its booking, tracking and what to do next. */
export function ParcelPanel({ order, onBook }: { order: ParcelOrder; onBook: () => void }) {
  const actions = useParcelActions(order);
  const booking = order.courier ?? null;
  if (!booking)
    return (
      <EmptyState
        icon={Truck}
        title="No courier booked yet"
        description={
          order.status === "packed"
            ? "Book a courier to collect the packed parcel."
            : "Pack the order first; then book a courier to collect it."
        }
        action={
          actions.includes("book") ? (
            <Button onClick={onBook}>
              <Truck aria-hidden />
              Book courier
            </Button>
          ) : undefined
        }
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <BookingStatus status={booking.status} />
        <span className="text-sm text-muted-foreground">
          {COURIER_PROVIDER_LABELS[booking.courier]}
        </span>
        <Link href={`/couriers/${booking.id}`} className="text-sm hover:underline">
          Open the booking
        </Link>
      </div>
      {booking.status === "failed" ? (
        <Alert tone="destructive" title="The courier did not take the parcel">
          {booking.error ?? "No reason was given."} Check the address and weight, then book again.
        </Alert>
      ) : null}
      {booking.status === "returned" ? (
        <Alert tone="warning" title="The parcel came back">
          Take the return in when the parcel is back on the shelf.
        </Alert>
      ) : null}
      <ParcelButtons order={order} booking={booking} actions={actions} onBook={onBook} />
      <BookingDetails booking={booking} />
      <Tracking booking={booking} />
    </div>
  );
}
