"use client";

import {
  addBusinessDays,
  businessDateOf,
  FORECAST_EVENT_KIND_LABELS,
  type ForecastEventDto,
} from "@supershop/shared";
import { Power } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { FormError } from "@/components/form/field";
import { FormLayout } from "@/components/form/form-layout";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import {
  useCalendarMutation,
  useForecastCalendar,
  useForecastEvent,
  useForecastEventMutation,
} from "./forecast-api";
import {
  cycleText,
  dateRangeText,
  eventChanges,
  eventForm,
  eventProblems,
  eventScope,
  hijriText,
  nextText,
  OCCURRENCE_SOURCE_LABELS,
  rampText,
  whenText,
} from "./forecast-model";
import { ActiveBadge, errorText, EVENTS, Uplift } from "./forecast-event-parts";
import { EventFields } from "./forecast-event-fields";
import { ConfirmDatesDialog, type DatesTarget } from "./forecast-confirm-dates";

function EventSettings({ event, canEdit }: { event: ForecastEventDto; canEdit: boolean }) {
  const saved = eventForm(event);
  const [form, setForm] = useState(saved);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { update } = useForecastEventMutation();
  const problems = eventProblems(form);
  const changes = eventChanges(event, form);
  const dirty = Object.keys(changes).length > 0;
  const submit = (submitted: FormEvent<HTMLFormElement>) => {
    submitted.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0 || !dirty) return;
    setError(null);
    update.mutate(
      { id: event.id, body: changes },
      {
        onSuccess: () => {
          setTried(false);
          toast.success("Saved");
        },
        onError: (caught) => setError(errorText(caught)),
      },
    );
  };
  if (!canEdit)
    return (
      <dl className="grid max-w-240 grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted-foreground">Applies to</dt>
        <dd>{eventScope(event)}</dd>
        <dt className="text-muted-foreground">Note</dt>
        <dd>{event.note ?? "—"}</dd>
      </dl>
    );
  return (
    <FormLayout
      onSubmit={submit}
      dirty={dirty}
      pending={update.isPending}
      submitLabel="Save changes"
      onCancel={dirty ? () => setForm(saved) : undefined}
      error={<FormError message={error} />}
    >
      <EventFields form={form} onChange={setForm} problems={problems} showProblems={tried} />
    </FormLayout>
  );
}

const DATES_WINDOW_DAYS = 365;

/** BIZ-11: the event's coming occurrences, which dates are confirmed, and the years still missing. */
function EventDates({ event, canEdit }: { event: ForecastEventDto; canEdit: boolean }) {
  const [today] = useState(() => businessDateOf(new Date()));
  const calendar = useForecastCalendar(today, addBusinessDays(today, DATES_WINDOW_DAYS), "");
  const [target, setTarget] = useState<DatesTarget | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const { remove } = useCalendarMutation();
  const notes = new Map(event.confirmedDates.map((dates) => [dates.cycle, dates.note ?? ""]));
  const ours = calendar.data?.events.find((entry) => entry.id === event.id);
  const confirmAction = (row: { cycle: string; startsOn: string; endsOn: string }) =>
    canEdit ? (
      <Button
        variant="outline"
        size="sm"
        onClick={() => setTarget({ ...row, note: notes.get(row.cycle) ?? "" })}
      >
        {notes.has(row.cycle) ? "Change the dates" : "Confirm the dates"}
      </Button>
    ) : null;
  return (
    <div className="flex max-w-240 flex-col gap-6">
      {event.recurrence === "once" ? (
        <p className="text-sm text-muted-foreground">
          A one-off event: its dates are on the Settings tab.
        </p>
      ) : null}
      {ours && ours.missingCycles.length > 0 ? (
        <Alert tone="warning" title="Dates needed">
          {ours.missingCycles.map((cycle) => cycleText(cycle, event.recurrence)).join(", ")}: enter
          the dates so the forecast can expect this event.
          {canEdit ? (
            <span className="mt-2 flex flex-wrap gap-2">
              {ours.missingCycles.map((cycle) => (
                <Button
                  key={cycle}
                  variant="outline"
                  size="sm"
                  onClick={() => setTarget({ cycle, startsOn: "", endsOn: "", note: "" })}
                >
                  Enter the dates for {cycleText(cycle, event.recurrence)}
                </Button>
              ))}
            </span>
          ) : null}
        </Alert>
      ) : null}
      <section className="flex flex-col gap-2" aria-labelledby="event-coming">
        <h2 id="event-coming" className="text-base font-semibold">
          In the next 12 months
        </h2>
        {calendar.isPending ? <Skeleton className="h-24 w-full" /> : null}
        {calendar.isError ? (
          <ErrorState error={calendar.error} onRetry={() => void calendar.refetch()} />
        ) : null}
        {ours && ours.occurrences.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing in the next 12 months.</p>
        ) : null}
        {ours && ours.occurrences.length > 0 ? (
          <ul className="flex flex-col divide-y rounded-md border" aria-label="Coming dates">
            {ours.occurrences.map((occurrence) => (
              <li
                key={`${occurrence.cycle}-${occurrence.startsOn}`}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">
                    {dateRangeText(occurrence.startsOn, occurrence.endsOn)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {occurrence.hijri
                      ? hijriText(occurrence.hijri)
                      : cycleText(occurrence.cycle, event.recurrence)}
                    {occurrence.impactFrom !== occurrence.startsOn ||
                    occurrence.impactTo !== occurrence.endsOn
                      ? ` · demand changes ${dateRangeText(occurrence.impactFrom, occurrence.impactTo)}`
                      : ""}
                  </span>
                </div>
                <span className="flex items-center gap-2">
                  <Badge tone={occurrence.source === "confirmed" ? "success" : "neutral"}>
                    {OCCURRENCE_SOURCE_LABELS[occurrence.source]}
                  </Badge>
                  {event.recurrence === "once" ? null : confirmAction(occurrence)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {event.recurrence === "once" ? null : (
        <section className="flex flex-col gap-2" aria-labelledby="event-confirmed">
          <h2 id="event-confirmed" className="text-base font-semibold">
            Confirmed dates
          </h2>
          {event.confirmedDates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              None yet. Until dates are confirmed the forecast uses the expected ones.
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-md border" aria-label="Confirmed dates">
              {event.confirmedDates.map((dates) => (
                <li
                  key={dates.cycle}
                  className="flex flex-wrap items-center justify-between gap-2 p-3"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">
                      {cycleText(dates.cycle, event.recurrence)}:{" "}
                      {dateRangeText(dates.startsOn, dates.endsOn)}
                    </span>
                    {dates.note ? (
                      <span className="text-xs text-muted-foreground">{dates.note}</span>
                    ) : null}
                  </div>
                  {canEdit ? (
                    <span className="flex gap-2">
                      {confirmAction(dates)}
                      <Button variant="ghost" size="sm" onClick={() => setRemoving(dates.cycle)}>
                        Remove
                      </Button>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <ConfirmDatesDialog event={event} target={target} onClose={() => setTarget(null)} />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? undefined : setRemoving(null))}
        title={`Remove the confirmed dates for ${removing ? cycleText(removing, event.recurrence) : ""}?`}
        description="The forecast goes back to the expected dates (or none, for an event whose dates are entered each year)."
        confirmLabel="Remove"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(
            { id: event.id, cycle: removing },
            {
              onSuccess: () => {
                toast.success("Confirmed dates removed");
                setRemoving(null);
              },
              onError: (caught) => toast.error(errorText(caught)),
            },
          );
        }}
      />
    </div>
  );
}

export function EventPage({ id }: { id: string }) {
  const event = useForecastEvent(id);
  const { can } = useSession();
  const { update } = useForecastEventMutation();
  if (event.isPending) return <PageSkeleton rows={8} />;
  if (event.isError) return <ErrorState error={event.error} onRetry={() => void event.refetch()} />;
  const data = event.data;
  const canEdit = can("forecast.manage");
  return (
    <DocumentPage
      title={data.name}
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Forecast events", href: EVENTS },
        { label: data.name },
      ]}
      status={<ActiveBadge active={data.isActive} />}
      facts={[
        { label: "When", value: whenText(data) },
        { label: "Next", value: nextText(data.next) },
        { label: "Kind", value: FORECAST_EVENT_KIND_LABELS[data.kind] },
        { label: "Demand", value: <Uplift bp={data.upliftBp} /> },
        { label: "Build-up", value: rampText("up", data.rampUpDays, data.rampUpBp) },
        { label: "Wind-down", value: rampText("down", data.rampDownDays, data.rampDownBp) },
        { label: "Applies to", value: eventScope(data) },
      ]}
      actions={
        canEdit
          ? [
              {
                label: data.isActive ? "Turn off" : "Turn on",
                icon: Power,
                disabled: update.isPending,
                onSelect: () =>
                  update.mutate(
                    { id: data.id, body: { isActive: !data.isActive } },
                    {
                      onSuccess: (next) =>
                        toast.success(next.isActive ? "Turned on" : "Turned off"),
                      onError: (caught) => toast.error(errorText(caught)),
                    },
                  ),
              },
            ]
          : []
      }
      tabs={[
        {
          value: "settings",
          label: canEdit ? "Settings" : "Details",
          content: <EventSettings key={data.updatedAt} event={data} canEdit={canEdit} />,
        },
        {
          value: "dates",
          label: "Dates",
          content: <EventDates event={data} canEdit={canEdit} />,
        },
      ]}
      timeline={{ entityType: "forecast_event", entityId: data.id }}
    />
  );
}
