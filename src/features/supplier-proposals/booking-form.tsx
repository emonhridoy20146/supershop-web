"use client";

import { businessDateOf, uuidv7, type DockSlot } from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { describedBy, Field, FormError } from "@/components/form/field";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { addDays, bookableStarts, runText } from "./model";

export interface BookingBody {
  readonly id: string;
  readonly branchId: string;
  readonly date: string;
  readonly startTime: string;
  readonly slots: number;
  readonly asnId: string | null;
  readonly purchaseOrderId: null;
  readonly vehicleNo: string | null;
  readonly driverName: string | null;
  readonly driverPhone: string | null;
  readonly note: string | null;
}

/**
 * SUP-16: book a time at a branch's receiving dock — the day, how many slots unloading takes,
 * a start the dock still has room for, and the vehicle. Used by the portal and by staff booking
 * for a supplier.
 */
export function DockBookingForm({
  title,
  description,
  branch,
  bookAheadDays,
  loadSlots,
  before,
  asns,
  ready = true,
  submit,
  onDone,
}: {
  title: string;
  description: string;
  /** The branch, or a picker for it when the supplier chooses. */
  branch: { readonly id: string; readonly name: string } | null;
  bookAheadDays: number;
  loadSlots: (branchId: string, date: string) => Promise<DockSlot[]>;
  /** Fields shown first (a supplier or branch picker). */
  before?: ReactNode;
  /** The supplier's open shipping notices it may book for. */
  asns?: readonly { readonly id: string; readonly label: string }[];
  /** False while a field in `before` is still empty. */
  ready?: boolean;
  submit: (body: BookingBody) => Promise<unknown>;
  onDone: () => void;
}) {
  const today = businessDateOf(new Date());
  const [id] = useState(uuidv7);
  const [date, setDate] = useState(today);
  const [count, setCount] = useState("1");
  const [start, setStart] = useState("");
  const [asnId, setAsnId] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [driver, setDriver] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const last = addDays(today, bookAheadDays);
  const validDate = date >= today && date <= last;
  const slots = useQuery({
    queryKey: ["dock-slots", branch?.id, date],
    queryFn: () => loadSlots(branch?.id ?? "", date),
    enabled: Boolean(branch) && validDate,
  });
  const starts = bookableStarts(slots.data ?? [], Number(count));
  const book = useMutation({ mutationFn: submit });
  const blank = (value: string) => (value.trim() === "" ? null : value.trim());
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!branch || !ready) return setProblem("Fill in the fields above first");
        if (!start || !starts.includes(start)) return setStartError("Choose a free time");
        setProblem(null);
        book.mutate(
          {
            id,
            branchId: branch.id,
            date,
            startTime: start,
            slots: Number(count),
            asnId: asnId || null,
            purchaseOrderId: null,
            vehicleNo: blank(vehicle),
            driverName: blank(driver),
            driverPhone: blank(phone),
            note: blank(note),
          },
          {
            onSuccess: onDone,
            onError: (failure) => {
              if (failure instanceof ApiError && failure.rule === "DOCK_SLOT_UNAVAILABLE") {
                setStart("");
                void slots.refetch();
                setStartError("That time has just been taken or is not open. Choose another.");
                return;
              }
              setProblem(errorMessage(failure));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {before}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="dock-date"
          label="Day"
          required
          hint={`Up to ${formatDate(last)}`}
          error={validDate ? undefined : "Choose a day from today within the booking window"}
        >
          <Input
            {...describedBy(
              "dock-date",
              validDate ? undefined : "Choose a day from today within the booking window",
            )}
            type="date"
            value={date}
            min={today}
            max={last}
            onChange={(event) => {
              setDate(event.target.value);
              setStart("");
            }}
          />
        </Field>
        <Field id="dock-count" label="Unloading takes" required>
          <SelectControl
            id="dock-count"
            value={count}
            placeholder="1 slot"
            onChange={(value) => {
              setCount(value);
              setStart("");
            }}
            options={[1, 2, 3, 4].map((value) => ({
              value: String(value),
              label: `${value} slot${value === 1 ? "" : "s"}`,
            }))}
          />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-2" aria-describedby="dock-start-error">
        <legend className="mb-1 text-sm font-medium">Start time</legend>
        {!branch || !ready ? (
          <p className="text-sm text-muted-foreground">Choose the fields above first.</p>
        ) : !validDate ? null : slots.isPending ? (
          <PageSkeleton rows={1} />
        ) : slots.isError ? (
          <ErrorState error={slots.error} onRetry={() => void slots.refetch()} />
        ) : slots.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            The dock at {branch.name} is closed that day.
          </p>
        ) : starts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No time that day has {count === "1" ? "a free slot" : `${count} free slots in a row`}.
            Try another day.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {slots.data
              .filter((slot) => starts.includes(slot.startTime))
              .map((slot) => (
                <Button
                  key={slot.startTime}
                  type="button"
                  size="sm"
                  variant={start === slot.startTime ? "default" : "outline"}
                  aria-pressed={start === slot.startTime}
                  onClick={() => {
                    setStart(slot.startTime);
                    setStartError(null);
                  }}
                >
                  {runText(slots.data, slot.startTime, Number(count))}
                  <span className="text-xs opacity-80">
                    {slot.free} of {slot.capacity} free
                  </span>
                </Button>
              ))}
          </div>
        )}
        {startError ? (
          <p id="dock-start-error" className="text-sm text-destructive-strong">
            {startError}
          </p>
        ) : null}
      </fieldset>
      {asns && asns.length > 0 ? (
        <Field id="dock-asn" label="For shipping notice" hint="Optional">
          <SelectControl
            id="dock-asn"
            value={asnId}
            onChange={setAsnId}
            placeholder="Not linked"
            noneLabel="Not linked"
            options={asns.map((asn) => ({ value: asn.id, label: asn.label }))}
          />
        </Field>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="dock-vehicle" label="Vehicle number">
          <Input
            id="dock-vehicle"
            value={vehicle}
            maxLength={30}
            autoComplete="off"
            onChange={(event) => setVehicle(event.target.value)}
          />
        </Field>
        <Field id="dock-driver" label="Driver">
          <Input
            id="dock-driver"
            value={driver}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => setDriver(event.target.value)}
          />
        </Field>
        <Field id="dock-phone" label="Driver's phone">
          <Input
            id="dock-phone"
            value={phone}
            maxLength={20}
            inputMode="tel"
            autoComplete="off"
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
      </div>
      <Field id="dock-note" label="Note" hint="Optional, e.g. needs a forklift">
        <Textarea
          id="dock-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={book.isPending}>
          <CalendarCheck aria-hidden />
          Book
        </Button>
      </DialogFooter>
    </form>
  );
}
