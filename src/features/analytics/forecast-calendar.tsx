"use client";

import { addBusinessDays, businessDateOf } from "@supershop/shared";
import { CalendarDays, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useCalendarMutation, useForecastCalendar } from "./forecast-api";
import { ConfirmDatesDialog } from "./forecast-confirm-dates";
import { EVENTS } from "./forecast-event-parts";
import {
  CALENDAR_DAY_CHOICES,
  calendarMonths,
  cycleText,
  dateRangeText,
  hijriText,
  liftProblem,
  liftValue,
  missingDates,
  OCCURRENCE_SOURCE_LABELS,
  promotionLiftText,
  type CalendarRow,
} from "./forecast-model";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Not saved. Try again.";
}

type DatesTarget = { cycle: string; startsOn: string; endsOn: string; note: string };
type DatesEvent = Pick<CalendarRow["event"], "id" | "name" | "recurrence">;
type LiftTarget = { id: string; name: string; upliftBp: number | null };

/** BIZ-11/12: every event and planned promotion in the coming months, with dates to confirm. */
export function ForecastCalendar() {
  const { can } = useSession();
  const canEdit = can("forecast.manage");
  const [today] = useState(() => businessDateOf(new Date()));
  const [days, setDays] = useState<string>(CALENDAR_DAY_CHOICES[1].value);
  const [branchId, setBranchId] = useState("");
  const branches = useAllBranches("active");
  const calendar = useForecastCalendar(today, addBusinessDays(today, Number(days)), branchId);
  const [dates, setDates] = useState<{ event: DatesEvent; target: DatesTarget } | null>(null);
  const [lift, setLift] = useState<LiftTarget | null>(null);
  const header = (
    <PageHeader
      title="Event calendar"
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Forecast events", href: EVENTS },
        { label: "Calendar" },
      ]}
      description="When each festival, holiday and campaign falls, and the promotions planned, as the forecast sees them. Confirm Hijri dates after the moon sighting and enter Puja dates each year."
    />
  );
  const toolbar = (
    <div className="flex flex-wrap gap-3">
      <div className="w-full sm:w-56">
        <SelectControl
          id="calendar-window"
          ariaLabel="Window"
          value={days}
          onChange={setDays}
          placeholder="Window"
          options={CALENDAR_DAY_CHOICES}
        />
      </div>
      <div className="w-full sm:w-64">
        <SelectControl
          id="calendar-branch"
          ariaLabel="Branch"
          value={branchId}
          onChange={setBranchId}
          placeholder="Every branch"
          noneLabel="Every branch"
          options={(branches.data ?? []).map((branch) => ({
            value: branch.id,
            label: branch.name,
          }))}
        />
      </div>
    </div>
  );
  if (calendar.isPending)
    return (
      <>
        {header}
        <PageSkeleton rows={8} />
      </>
    );
  if (calendar.isError)
    return (
      <>
        {header}
        <ErrorState error={calendar.error} onRetry={() => void calendar.refetch()} />
      </>
    );
  const data = calendar.data;
  const months = calendarMonths(data);
  const missing = missingDates(data);
  const confirm = (event: DatesEvent, row: { cycle: string; startsOn: string; endsOn: string }) =>
    setDates({ event, target: { ...row, note: "" } });
  return (
    <>
      {header}
      <div className="flex flex-col gap-6">
        {toolbar}
        {missing.length > 0 ? (
          <Alert tone="warning" title="Dates needed">
            <span className="flex flex-col gap-2">
              <span>These events are entered each year and have no dates yet:</span>
              <span className="flex flex-wrap gap-2">
                {missing.map((entry) =>
                  canEdit ? (
                    <Button
                      key={`${entry.eventId}-${entry.cycle}`}
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        confirm(
                          { id: entry.eventId, name: entry.name, recurrence: "dated" },
                          { cycle: entry.cycle, startsOn: "", endsOn: "" },
                        )
                      }
                    >
                      Enter the dates: {entry.name} {entry.cycle}
                    </Button>
                  ) : (
                    <Link
                      key={`${entry.eventId}-${entry.cycle}`}
                      href={`${EVENTS}/${entry.eventId}?tab=dates`}
                      className="underline underline-offset-2"
                    >
                      {entry.name} {entry.cycle}
                    </Link>
                  ),
                )}
              </span>
            </span>
          </Alert>
        ) : null}
        <section className="flex flex-col gap-4" aria-labelledby="calendar-events">
          <h2 id="calendar-events" className="text-base font-semibold">
            Events
          </h2>
          {months.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="No events in this window"
              description="Add the standard Bangladesh calendar or your own events from the events list."
              action={
                <Button asChild variant="outline">
                  <Link href={EVENTS}>Forecast events</Link>
                </Button>
              }
            />
          ) : (
            months.map((month) => (
              <section key={month.key} aria-label={month.label} className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-muted-foreground">{month.label}</h3>
                <ul className="flex flex-col divide-y rounded-md border">
                  {month.rows.map((row) => (
                    <CalendarItem
                      key={`${row.event.id}-${row.cycle}-${row.startsOn}`}
                      row={row}
                      onConfirm={
                        // Confirmed dates (and their note) are changed on the event's Dates tab.
                        canEdit && row.event.recurrence !== "once" && row.source === "computed"
                          ? () => confirm(row.event, row)
                          : undefined
                      }
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </section>
        <section className="flex flex-col gap-2" aria-labelledby="calendar-promotions">
          <h2 id="calendar-promotions" className="text-base font-semibold">
            Promotions
          </h2>
          <p className="text-sm text-muted-foreground">
            Active promotions in the window (coupon-only ones excluded) and the lift in demand the
            forecast gives their products.
          </p>
          {data.promotions.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="No promotions in this window"
              description="Planned promotions appear here with the lift the forecast expects."
            />
          ) : (
            <ul className="flex flex-col divide-y rounded-md border" aria-label="Promotions">
              {data.promotions.map((promotion) => (
                <li
                  key={promotion.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-3"
                >
                  <div className="flex flex-col gap-0.5">
                    <Link
                      href={`/promotions/${promotion.id}`}
                      className="text-sm font-medium underline-offset-2 hover:underline"
                    >
                      {promotion.name}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {promotion.endsOn
                        ? dateRangeText(promotion.startsOn, promotion.endsOn)
                        : `From ${dateRangeText(promotion.startsOn, promotion.startsOn)}, no end`}{" "}
                      · {promotionLiftText(promotion.forecastUpliftBp)}
                    </span>
                  </div>
                  {canEdit ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setLift({
                          id: promotion.id,
                          name: promotion.name,
                          upliftBp: promotion.forecastUpliftBp,
                        })
                      }
                    >
                      Set the lift
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {dates ? (
        <ConfirmDatesDialog
          event={dates.event}
          target={dates.target}
          onClose={() => setDates(null)}
        />
      ) : null}
      <PromotionLiftDialog target={lift} onClose={() => setLift(null)} />
    </>
  );
}

function CalendarItem({ row, onConfirm }: { row: CalendarRow; onConfirm?: () => void }) {
  const ramps = row.impactFrom !== row.startsOn || row.impactTo !== row.endsOn;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 p-3">
      <div className="flex flex-col gap-0.5">
        <Link
          href={`${EVENTS}/${row.event.id}?tab=dates`}
          className="text-sm font-medium underline-offset-2 hover:underline"
        >
          {row.event.name}
        </Link>
        <span className="text-xs text-muted-foreground">
          {dateRangeText(row.startsOn, row.endsOn)}
          {row.hijri ? ` · ${hijriText(row.hijri)}` : ""}
          {ramps ? ` · demand changes ${dateRangeText(row.impactFrom, row.impactTo)}` : ""}
        </span>
      </div>
      <span className="flex flex-wrap items-center gap-2">
        {row.event.isActive ? null : <Badge tone="neutral">Off</Badge>}
        <Badge tone={row.source === "confirmed" ? "success" : "neutral"}>
          {OCCURRENCE_SOURCE_LABELS[row.source]}
        </Badge>
        {onConfirm ? (
          <Button
            variant="outline"
            size="sm"
            onClick={onConfirm}
            aria-label={`Confirm the dates: ${row.event.name} ${cycleText(row.cycle, row.event.recurrence)}`}
          >
            Confirm the dates
          </Button>
        ) : null}
      </span>
    </li>
  );
}

/** BIZ-12: the lift in demand the forecast gives a promotion; empty = learnt. */
export function PromotionLiftDialog({
  target,
  onClose,
}: {
  target: LiftTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        {target ? <PromotionLiftForm key={target.id} target={target} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

const PERCENT_DIVISOR = 100;

function PromotionLiftForm({ target, onClose }: { target: LiftTarget; onClose: () => void }) {
  const [text, setText] = useState(
    target.upliftBp === null ? "" : String(target.upliftBp / PERCENT_DIVISOR),
  );
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lift } = useCalendarMutation();
  const problem = liftProblem(text);
  const submit = (submitted: FormEvent<HTMLFormElement>) => {
    submitted.preventDefault();
    setTried(true);
    if (problem) return;
    setError(null);
    lift.mutate(
      { promotionId: target.id, upliftBp: liftValue(text) },
      {
        onSuccess: () => {
          toast.success(`Forecast lift saved for ${target.name}`);
          onClose();
        },
        onError: (caught) => setError(errorText(caught)),
      },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Forecast lift: {target.name}</DialogTitle>
        <DialogDescription>
          How much more its products sell while it runs. Leave empty to use what past promotions of
          each product showed.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="promotion-lift"
        label="Lift (%)"
        hint="E.g. 25 for a quarter more."
        error={tried ? (problem ?? undefined) : undefined}
      >
        <Input
          id="promotion-lift"
          inputMode="decimal"
          value={text}
          onChange={(changed) => setText(changed.target.value)}
        />
      </Field>
      <FormError message={error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={lift.isPending}>
          {lift.isPending ? "Saving…" : "Save the lift"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const notForecastText = (promotion: { isActive: boolean; couponOnly: boolean }) => {
  if (promotion.couponOnly) return "Not forecast: coupon-only";
  return promotion.isActive ? "Not forecast" : "Not forecast while switched off";
};

/**
 * BIZ-12: the lift the forecast gives a promotion, on the promotion's page. Read from the calendar
 * on its first day; coupon-only and switched-off promotions are not forecast, so show nothing.
 */
export function PromotionForecastLift({
  promotion,
}: {
  promotion: { id: string; name: string; startsAt: string; isActive: boolean; couponOnly: boolean };
}) {
  const { can } = useSession();
  const day = businessDateOf(new Date(promotion.startsAt));
  const calendar = useForecastCalendar(day, day, "", can("forecast.view"));
  const [lift, setLift] = useState<LiftTarget | null>(null);
  if (!can("forecast.view")) return null;
  if (calendar.isPending) return <span className="text-muted-foreground">Loading…</span>;
  if (calendar.isError) return <span className="text-muted-foreground">Not available</span>;
  const found = calendar.data.promotions.find((entry) => entry.id === promotion.id);
  if (!found) return <span className="text-muted-foreground">{notForecastText(promotion)}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {promotionLiftText(found.forecastUpliftBp)}
      {can("forecast.manage") ? (
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0"
          onClick={() =>
            setLift({ id: found.id, name: found.name, upliftBp: found.forecastUpliftBp })
          }
        >
          Set the forecast lift
        </Button>
      ) : null}
      <PromotionLiftDialog target={lift} onClose={() => setLift(null)} />
    </span>
  );
}
