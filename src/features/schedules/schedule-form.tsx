"use client";

import {
  formatQty,
  milliQty,
  ORDER_SCHEDULE_FREQUENCIES,
  ORDER_SCHEDULE_FREQUENCY_LABELS,
  SUBSTITUTION_PREFERENCE_LABELS,
  SUBSTITUTION_PREFERENCES,
  type StoreSlotDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ShoppingCart, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelectControl } from "@/features/settings/form-controls";
import { errorMessage } from "@/features/settings/common";
import { AddressFields, placeToAddress } from "@/features/store/address";
import { AddressSearch } from "@/features/store/address-search";
import { SUBSTITUTION_NOTES } from "@/features/store/checkout";
import type { StoreBranchDto } from "@supershop/shared";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  cadenceText,
  earliestRun,
  SCHEDULE_PAYMENT_LABELS,
  SCHEDULE_PAYMENT_METHODS,
  scheduleProblems,
  type ScheduleField,
  type ScheduleForm,
  type ScheduleLine,
} from "./model";

const CHOICE =
  "flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring";

/** A row of radio cards: one choice, each with a line under it. */
function Choices<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
  columns = "sm:grid-cols-3",
}: {
  name: string;
  legend: string;
  value: T;
  options: readonly { value: T; label: string; note?: string; off?: boolean }[];
  onChange: (value: T) => void;
  columns?: string;
}) {
  return (
    <fieldset className={cn("grid gap-2", columns)}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(CHOICE, option.off && "cursor-not-allowed opacity-60")}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={option.off}
            onChange={() => onChange(option.value)}
            className="mt-1 accent-primary"
          />
          <span className="flex flex-col">
            <span className="font-medium">{option.label}</span>
            {option.note ? (
              <span className="text-xs text-muted-foreground">{option.note}</span>
            ) : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** The branch's delivery times on the first day: a weekly run keeps that weekday's time. */
function useFirstDaySlots(branchId: string, date: string) {
  return useQuery({
    queryKey: ["store", "slots", branchId, date] as const,
    queryFn: () =>
      api.get<StoreSlotDto[]>("/store/slots", {
        branchId: null,
        query: { branchId, from: date },
      }),
    enabled: date !== "",
    select: (slots) => slots.filter((slot) => slot.date === date),
  });
}

/** What the API said is wrong with the schedule: its message, then each problem it lists. */
function refusalText(error: unknown): string | null {
  if (!error) return null;
  if (!(error instanceof ApiError) || error.rule !== "ORDER_SCHEDULE_INVALID")
    return errorMessage(error);
  return error.message;
}

function Lines({
  lines,
  onChange,
  problem,
  cartLines,
}: {
  lines: readonly ScheduleLine[];
  onChange: (lines: readonly ScheduleLine[]) => void;
  problem?: string | undefined;
  /** The cart, to take its products instead (when changing a schedule). */
  cartLines?: readonly ScheduleLine[];
}) {
  return (
    <div className="flex flex-col gap-3">
      {lines.length > 0 ? (
        <ol className="divide-y rounded-lg border" aria-label="Products in the order">
          {lines.map((line) => (
            <li key={line.variantId} className="flex items-center justify-between gap-3 p-3">
              <span className="flex min-w-0 flex-col">
                <span className="font-medium break-words">{line.name}</span>
                <span className="text-sm text-muted-foreground">
                  {formatQty(milliQty(line.qtyMilli))} {line.unitLabel.replace("per ", "")}
                  {line.substitution
                    ? ` · if it runs out: ${SUBSTITUTION_PREFERENCE_LABELS[line.substitution].toLowerCase()}`
                    : ""}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${line.name}`}
                onClick={() =>
                  onChange(lines.filter((entry) => entry.variantId !== line.variantId))
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
      ) : null}
      {problem ? (
        <p id="schedule-lines-error" role="alert" className="text-sm text-destructive-strong">
          {problem}
        </p>
      ) : null}
      {cartLines && cartLines.length > 0 ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => onChange(cartLines)}
        >
          <ShoppingCart aria-hidden />
          Use the {cartLines.length} {cartLines.length === 1 ? "product" : "products"} in my cart
          instead
        </Button>
      ) : null}
    </div>
  );
}

/**
 * ONL-17 (D-172): the customer's regular order — what, how often, from when, and how it comes.
 * Each run is an ordinary order at that day's prices; nothing is paid now.
 */
export function ScheduleFormView({
  branch,
  initial,
  today,
  submitLabel,
  pending,
  error,
  onSubmit,
  cartLines,
  footer,
}: {
  branch: StoreBranchDto;
  initial: ScheduleForm;
  today: string;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: (form: ScheduleForm) => void;
  cartLines?: readonly ScheduleLine[];
  footer?: ReactNode;
}) {
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<ScheduleForm>) => setForm((current) => ({ ...current, ...patch }));
  const problems = scheduleProblems(form, today);
  const shown = (field: ScheduleField) => (tried ? problems[field] : undefined);
  const slots = useFirstDaySlots(branch.id, form.firstDate);
  const canDeliver = branch.zones > 0;
  const refusal = refusalText(error);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length === 0) onSubmit(form);
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. What and how often</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field id="schedule-name" label="Name" required error={shown("name")}>
            <Input
              {...describedBy("schedule-name", shown("name"))}
              maxLength={60}
              placeholder="e.g. Weekly groceries"
              value={form.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Lines
            lines={form.lines}
            onChange={(lines) => set({ lines })}
            problem={shown("lines")}
            {...(cartLines ? { cartLines } : {})}
          />
          <Choices
            name="frequency"
            legend="How often"
            value={form.frequency}
            columns="grid-cols-2 sm:grid-cols-4"
            options={ORDER_SCHEDULE_FREQUENCIES.map((value) => ({
              value,
              label: ORDER_SCHEDULE_FREQUENCY_LABELS[value],
            }))}
            onChange={(frequency) => set({ frequency })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="schedule-first"
              label={form.frequency === "once" ? "On" : "First order on"}
              required
              hint={form.firstDate ? cadenceText(form.frequency, form.firstDate) : undefined}
              error={shown("firstDate")}
            >
              <Input
                {...describedBy("schedule-first", shown("firstDate"))}
                type="date"
                min={earliestRun(today)}
                value={form.firstDate}
                onChange={(event) => set({ firstDate: event.target.value, slotId: "" })}
              />
            </Field>
            {form.frequency === "once" ? null : (
              <Field
                id="schedule-ends"
                label="Last order on (optional)"
                hint="Leave empty to keep it going until you stop it."
                error={shown("endsOn")}
              >
                <Input
                  {...describedBy("schedule-ends", shown("endsOn"))}
                  type="date"
                  min={form.firstDate || earliestRun(today)}
                  value={form.endsOn}
                  onChange={(event) => set({ endsOn: event.target.value })}
                />
              </Field>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">2. How you get it</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Choices
            name="schedule-fulfilment"
            legend="Delivery, pickup or courier"
            value={form.fulfilment}
            options={[
              {
                value: "delivery",
                label: "Home delivery",
                note: canDeliver ? "To your door" : "Not offered by this shop yet",
                off: !canDeliver,
              },
              {
                value: "pickup",
                label: "Pick up at the shop",
                note: branch.pickup ? (branch.address ?? branch.name) : "Not offered here",
                off: !branch.pickup,
              },
              {
                value: "courier",
                label: "Courier",
                note: "Outside our delivery areas, anywhere in Bangladesh",
              },
            ]}
            onChange={(fulfilment) => set({ fulfilment, slotId: "" })}
          />
          {form.fulfilment === "pickup" ? null : (
            <>
              <AddressSearch
                prefix="schedule-address"
                onPick={(place) => set({ address: placeToAddress(form.address, place) })}
              />
              <AddressFields
                prefix="schedule-address"
                value={form.address}
                onChange={(address) => set({ address })}
                problem={(key) => shown(key)}
              />
            </>
          )}
          {form.fulfilment === "delivery" ? (
            <Field
              id="schedule-slot"
              label="Delivery time"
              hint={
                form.frequency === "monthly"
                  ? "A monthly order uses any open time that day."
                  : "The same time each run; the earliest open time when it is full."
              }
            >
              <SelectControl
                id="schedule-slot"
                value={form.slotId}
                onChange={(slotId) => set({ slotId })}
                placeholder={slots.isPending ? "Loading times…" : "Any time"}
                noneLabel="Any time the shop delivers"
                options={(slots.data ?? []).map((slot) => ({
                  value: slot.slotId,
                  label: `${slot.startTime}–${slot.endTime}`,
                }))}
                disabled={form.frequency === "monthly"}
              />
            </Field>
          ) : null}
          <Choices
            name="schedule-payment"
            legend="How you pay each order"
            value={form.paymentMethod}
            columns="sm:grid-cols-2"
            options={SCHEDULE_PAYMENT_METHODS.map((value) => ({
              value,
              label: SCHEDULE_PAYMENT_LABELS[value],
            }))}
            onChange={(paymentMethod) => set({ paymentMethod })}
          />
          <Choices
            name="schedule-substitution"
            legend="If something runs out"
            value={form.substitutionPreference}
            options={SUBSTITUTION_PREFERENCES.map((value) => ({
              value,
              label: SUBSTITUTION_PREFERENCE_LABELS[value],
              note: SUBSTITUTION_NOTES[value],
            }))}
            onChange={(substitutionPreference) => set({ substitutionPreference })}
          />
          <Field id="schedule-note" label="Note for the shop (optional)">
            <Textarea
              id="schedule-note"
              rows={2}
              maxLength={300}
              value={form.note}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
        </CardContent>
      </Card>

      <Alert tone="info" title="Nothing is paid now">
        Each order is placed early that morning at the day&apos;s prices and stock. We send an SMS
        with what was placed, or if something could not be.
      </Alert>
      <FormError message={refusal} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {submitLabel}
        </Button>
        {footer}
      </div>
    </form>
  );
}
