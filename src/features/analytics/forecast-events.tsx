"use client";

import {
  addBusinessDays,
  businessDateOf,
  FORECAST_EVENT_KIND_LABELS,
  FORECAST_EVENT_KINDS,
  FORECAST_EVENT_RECURRENCES,
  STANDARD_FORECAST_EVENT_KEYS,
  STANDARD_FORECAST_EVENTS,
  uuidv7,
  type ForecastEventDto,
  type ForecastEventRecurrence,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarDays, CalendarRange, Plus, Power, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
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
import { Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { fieldErrorsOf, useAllBranches } from "@/features/settings/common";
import { CheckboxList, SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import {
  FORECASTING,
  forecastKeys,
  useCalendarMutation,
  useForecastCalendar,
  useForecastEvent,
  useForecastEventMutation,
} from "./forecast-api";
import {
  cycleText,
  dateRangeText,
  datesProblem,
  emptyEvent,
  eventBody,
  eventChanges,
  eventForm,
  eventProblems,
  eventScope,
  HIJRI_MONTH_OPTIONS,
  hijriText,
  MONTH_OPTIONS,
  nextText,
  OCCURRENCE_SOURCE_LABELS,
  rampText,
  RECURRENCE_FIELDS,
  RECURRENCE_OPTIONS,
  upliftText,
  whenText,
  type EventForm,
  type EventProblems,
} from "./forecast-model";
import { MultiPick } from "./multi-pick";

export const EVENTS = "/analytics/events";
export const EVENT_CALENDAR = `${EVENTS}/calendar`;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Not saved. Try again.";
}

function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Off"}</Badge>;
}

function Uplift({ bp }: { bp: number }) {
  return (
    <span className={bp < 0 ? "text-destructive-strong" : "text-success-strong"}>
      {upliftText(bp)}
    </span>
  );
}

const columns: ColumnDef<ForecastEventDto>[] = [
  {
    id: "name",
    header: "Event",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Event", sortField: "name", csv: (event) => event.name },
  },
  {
    id: "startsOn",
    header: "When",
    cell: ({ row }) => whenText(row.original),
    meta: { label: "When", sortField: "startsOn", csv: (event) => whenText(event) },
  },
  {
    id: "next",
    header: "Next",
    cell: ({ row }) => nextText(row.original.next),
    meta: { label: "Next", lowPriority: true, csv: (event) => nextText(event.next) },
  },
  {
    id: "kind",
    header: "Kind",
    cell: ({ row }) => FORECAST_EVENT_KIND_LABELS[row.original.kind],
    meta: {
      label: "Kind",
      lowPriority: true,
      csv: (event) => FORECAST_EVENT_KIND_LABELS[event.kind],
    },
  },
  {
    id: "uplift",
    header: "Demand",
    cell: ({ row }) => <Uplift bp={row.original.upliftBp} />,
    meta: { label: "Demand", align: "right", csv: (event) => upliftText(event.upliftBp) },
  },
  {
    id: "scope",
    header: "Applies to",
    cell: ({ row }) => eventScope(row.original),
    meta: { label: "Applies to", lowPriority: true, csv: (event) => eventScope(event) },
  },
  {
    id: "active",
    header: "Status",
    cell: ({ row }) => <ActiveBadge active={row.original.isActive} />,
    meta: { label: "Status", csv: (event) => (event.isActive ? "Active" : "Off") },
  },
];

/** BIZ-11: festivals, holidays and campaigns that lift or lower demand in the forecast. */
export function EventsList() {
  const router = useRouter();
  const { can } = useSession();
  const [addingStandard, setAddingStandard] = useState(false);
  const screen = useListScreen<ForecastEventDto>({
    screen: "analytics.events",
    path: `${FORECASTING}/events`,
    queryKey: (query) => forecastKeys.events(query),
    sort: "-startsOn",
    filters: { kind: "", active: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const add = can("forecast.manage") ? (
    <Button asChild>
      <Link href={`${EVENTS}/new`}>
        <Plus aria-hidden />
        New event
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Forecast events"
        description="Ramadan, both Eids, Puja, Pohela Boishakh, payday, holidays and campaigns: days when demand differs from the usual. The forecast applies each active event, with its build-up and wind-down, to its branches and products."
        primaryAction={add}
        actions={[
          {
            label: "Event calendar",
            icon: CalendarDays,
            onSelect: () => router.push(EVENT_CALENDAR),
          },
          ...(can("forecast.manage")
            ? [
                {
                  label: "Add the standard calendar",
                  icon: Sparkles,
                  onSelect: () => setAddingStandard(true),
                },
              ]
            : []),
        ]}
      />
      <StandardCalendarDialog open={addingStandard} onOpenChange={setAddingStandard} />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(event) => event.id}
        onOpen={(event) => router.push(`${EVENTS}/${event.id}`)}
        caption="Forecast events"
        exportName="forecast-events"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search events",
            }}
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Every kind" },
                  ...FORECAST_EVENT_KINDS.map((kind) => ({
                    value: kind,
                    label: FORECAST_EVENT_KIND_LABELS[kind],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "active",
                label: "Status",
                value: state.filters.active ?? "",
                options: [
                  { value: "", label: "Active and off" },
                  { value: "true", label: "Active" },
                  { value: "false", label: "Off" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(event) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{event.name}</span>
              <ActiveBadge active={event.isActive} />
            </div>
            <span className="text-sm text-muted-foreground">
              {whenText(event)} · <Uplift bp={event.upliftBp} />
            </span>
            <span className="text-sm text-muted-foreground">Next: {nextText(event.next)}</span>
            <span className="text-sm text-muted-foreground">{eventScope(event)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={CalendarRange}
            title={screen.filtered ? "No events match" : "No events yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add the standard Bangladesh calendar (Ramadan, both Eids, Shab-e-Barat, Puja, Pohela Boishakh, payday) or your own days, so the forecast and reorder suggestions expect them."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

const RECURRENCE_HINTS: Readonly<Record<ForecastEventRecurrence, string>> = {
  once: "A one-off: a campaign, a strike, a flood.",
  hijri: "",
  yearly: "The same date every year, e.g. Pohela Boishakh on 14 April.",
  monthly: "The same day every month, e.g. payday. A day the month lacks means its last day.",
  dated:
    "Lunar-solar festivals such as Durga Puja: enter each year's dates on the event's Dates tab.",
};

type Shown = (key: keyof EventProblems) => string | undefined;

/** The inputs the chosen kind of date needs. */
function RuleFields({
  form,
  onChange,
  shown,
  disabled,
}: {
  form: EventForm;
  onChange: (form: EventForm) => void;
  shown: Shown;
  disabled?: boolean;
}) {
  const used = new Set(RECURRENCE_FIELDS[form.recurrence]);
  const set = (patch: Partial<EventForm>) => onChange({ ...form, ...patch });
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {used.has("startsOn") ? (
        <Field id="event-starts" label="First day" required error={shown("startsOn")}>
          <Input
            id="event-starts"
            type="date"
            value={form.startsOn}
            disabled={disabled}
            onChange={(event) => set({ startsOn: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("endsOn") ? (
        <Field id="event-ends" label="Last day" required error={shown("endsOn")}>
          <Input
            id="event-ends"
            type="date"
            value={form.endsOn}
            disabled={disabled}
            onChange={(event) => set({ endsOn: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("hijriMonth") ? (
        <Field id="event-hijri-month" label="Hijri month" required error={shown("hijriMonth")}>
          <SelectControl
            id="event-hijri-month"
            value={form.hijriMonth}
            disabled={disabled}
            onChange={(hijriMonth) => set({ hijriMonth })}
            placeholder="Choose the month"
            options={HIJRI_MONTH_OPTIONS}
            invalid={Boolean(shown("hijriMonth"))}
          />
        </Field>
      ) : null}
      {used.has("hijriDay") ? (
        <Field id="event-hijri-day" label="Hijri day" required error={shown("hijriDay")}>
          <Input
            id="event-hijri-day"
            inputMode="numeric"
            value={form.hijriDay}
            disabled={disabled}
            onChange={(event) => set({ hijriDay: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("month") ? (
        <Field id="event-month" label="Month" required error={shown("month")}>
          <SelectControl
            id="event-month"
            value={form.month}
            disabled={disabled}
            onChange={(month) => set({ month })}
            placeholder="Choose the month"
            options={MONTH_OPTIONS}
            invalid={Boolean(shown("month"))}
          />
        </Field>
      ) : null}
      {used.has("dayOfMonth") ? (
        <Field id="event-day" label="Day of the month" required error={shown("dayOfMonth")}>
          <Input
            id="event-day"
            inputMode="numeric"
            value={form.dayOfMonth}
            disabled={disabled}
            onChange={(event) => set({ dayOfMonth: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("lengthDays") ? (
        <Field id="event-length" label="Days it lasts" required error={shown("lengthDays")}>
          <Input
            id="event-length"
            inputMode="numeric"
            value={form.lengthDays}
            disabled={disabled}
            onChange={(event) => set({ lengthDays: event.target.value })}
          />
        </Field>
      ) : null}
    </div>
  );
}

function EventFields({
  form,
  onChange,
  problems,
  showProblems,
  disabled,
}: {
  form: EventForm;
  onChange: (form: EventForm) => void;
  problems: EventProblems;
  showProblems: boolean;
  disabled?: boolean;
}) {
  const branches = useAllBranches("active");
  const categories = useAllCategories();
  const shown = (key: keyof EventProblems) => (showProblems ? problems[key] : undefined);
  return (
    <>
      <FormSection title="Event">
        <Field id="event-name" label="Name" required error={shown("name")}>
          <Input
            id="event-name"
            value={form.name}
            maxLength={80}
            disabled={disabled}
            onChange={(event) => onChange({ ...form, name: event.target.value })}
          />
        </Field>
        <Field id="event-kind" label="Kind" required>
          <SelectControl
            id="event-kind"
            value={form.kind}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                ...form,
                kind: FORECAST_EVENT_KINDS.find((kind) => kind === next) ?? form.kind,
              })
            }
            placeholder="Choose a kind"
            options={FORECAST_EVENT_KINDS.map((kind) => ({
              value: kind,
              label: FORECAST_EVENT_KIND_LABELS[kind],
            }))}
          />
        </Field>
        <Field
          id="event-recurrence"
          label="Falls"
          required
          hint={
            form.recurrence === "hijri"
              ? "Worked out from the Hijri calendar each year; confirm the dates after the moon sighting."
              : RECURRENCE_HINTS[form.recurrence]
          }
        >
          <SelectControl
            id="event-recurrence"
            value={form.recurrence}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                ...form,
                recurrence:
                  FORECAST_EVENT_RECURRENCES.find((recurrence) => recurrence === next) ??
                  form.recurrence,
              })
            }
            placeholder="Choose how it falls"
            options={RECURRENCE_OPTIONS}
          />
        </Field>
        <RuleFields form={form} onChange={onChange} shown={shown} disabled={disabled} />
        <Field
          id="event-uplift"
          label="Change in demand (%)"
          required
          hint="40 means 40 % more than a usual day; -20 means 20 % less. From −90 to +500."
          error={shown("uplift")}
        >
          <Input
            id="event-uplift"
            inputMode="decimal"
            value={form.uplift}
            disabled={disabled}
            onChange={(event) => onChange({ ...form, uplift: event.target.value })}
          />
        </Field>
      </FormSection>
      <FormSection
        title="Build-up and wind-down"
        description="Demand often rises in the days before (shopping for Eid) and settles after. The build-up rises day by day to its change on the day before; the wind-down starts at its change the day after and fades."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="event-ramp-up-days" label="Build-up days" error={shown("rampUpDays")}>
            <Input
              id="event-ramp-up-days"
              inputMode="numeric"
              value={form.rampUpDays}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampUpDays: event.target.value })}
            />
          </Field>
          <Field
            id="event-ramp-up"
            label="Change on the day before (%)"
            hint="Empty: no change."
            error={shown("rampUp")}
          >
            <Input
              id="event-ramp-up"
              inputMode="decimal"
              value={form.rampUp}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampUp: event.target.value })}
            />
          </Field>
          <Field id="event-ramp-down-days" label="Wind-down days" error={shown("rampDownDays")}>
            <Input
              id="event-ramp-down-days"
              inputMode="numeric"
              value={form.rampDownDays}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampDownDays: event.target.value })}
            />
          </Field>
          <Field
            id="event-ramp-down"
            label="Change on the day after (%)"
            hint="Often negative: pantries are full."
            error={shown("rampDown")}
          >
            <Input
              id="event-ramp-down"
              inputMode="decimal"
              value={form.rampDown}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampDown: event.target.value })}
            />
          </Field>
        </div>
      </FormSection>
      <FormSection
        title="Applies to"
        description="Leave a list empty for every branch or every product. A category takes in the categories below it."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="event-branches" label="Branches">
            <MultiPick
              id="event-branches"
              label="Branches"
              noun={{ one: "branch", many: "branches" }}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: branch.name,
                hint: branch.code,
              }))}
              value={form.branchIds}
              onChange={(branchIds) => onChange({ ...form, branchIds })}
              loading={branches.isPending}
            />
          </Field>
          <Field id="event-categories" label="Products">
            <MultiPick
              id="event-categories"
              label="Products"
              noun={{ one: "category", many: "categories" }}
              options={categoryOptions(categories.data ?? [])}
              value={form.categoryIds}
              onChange={(categoryIds) => onChange({ ...form, categoryIds })}
              loading={categories.isPending}
            />
          </Field>
        </div>
        <Field id="event-note" label="Note" error={shown("note")}>
          <Textarea
            id="event-note"
            rows={3}
            maxLength={500}
            value={form.note}
            disabled={disabled}
            onChange={(event) => onChange({ ...form, note: event.target.value })}
          />
        </Field>
        <SwitchRow
          id="event-active"
          label="Active"
          description="Off keeps the event but the forecast ignores it."
          checked={form.isActive}
          onCheckedChange={(isActive) => onChange({ ...form, isActive })}
        />
      </FormSection>
    </>
  );
}

export function EventNew() {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const [form, setForm] = useState(() => emptyEvent(businessDateOf(new Date())));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { create } = useForecastEventMutation();
  const problems = eventProblems(form);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setError(null);
    create.mutate(eventBody(id, form), {
      onSuccess: (saved) => {
        toast.success(`Added “${saved.name}”`);
        router.push(`${EVENTS}/${saved.id}`);
      },
      onError: (caught) => setError(errorText(caught)),
    });
  };
  return (
    <>
      <PageHeader
        title="New forecast event"
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Forecast events", href: EVENTS },
          { label: "New" },
        ]}
        description="The forecast picks the event up on its next run."
      />
      <FormLayout
        onSubmit={submit}
        dirty
        pending={create.isPending}
        submitLabel="Add the event"
        onCancel={() => router.push(EVENTS)}
        error={<FormError message={error} />}
      >
        <EventFields form={form} onChange={setForm} problems={problems} showProblems={tried} />
      </FormLayout>
    </>
  );
}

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

/** BIZ-11: adds the standard Bangladesh calendar; events already added are left as they are. */
function StandardCalendarDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [keys, setKeys] = useState<string[]>([...STANDARD_FORECAST_EVENT_KEYS]);
  const [activate, setActivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { standard } = useCalendarMutation();
  const chosen = STANDARD_FORECAST_EVENT_KEYS.filter((key) => keys.includes(key));
  const submit = () => {
    if (chosen.length === 0) {
      setError("Choose at least one event");
      return;
    }
    setError(null);
    standard.mutate(
      { keys: chosen, activate },
      {
        onSuccess: (added) => {
          toast.success(
            added.length === 0
              ? "Those events were already added"
              : `Added ${added.length} event${added.length === 1 ? "" : "s"}${activate ? "" : ", switched off for review"}`,
          );
          onOpenChange(false);
        },
        onError: (caught) => setError(errorText(caught)),
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add the standard calendar</DialogTitle>
          <DialogDescription>
            Bangladesh&apos;s yearly festivals and payday, with planning defaults you can change.
            Hijri events follow the moon calendar each year; confirm their dates after the sighting.
            Events already added are skipped.
          </DialogDescription>
        </DialogHeader>
        <CheckboxList
          id="standard-events"
          legend="Events"
          value={keys}
          onChange={setKeys}
          disabled={standard.isPending}
          error={error ?? undefined}
          options={STANDARD_FORECAST_EVENT_KEYS.map((key) => {
            const standardEvent = STANDARD_FORECAST_EVENTS[key];
            return {
              value: key,
              label: `${standardEvent.name} · ${upliftText(standardEvent.upliftBp)}`,
              description: `${whenText({ ...standardEvent, startsOn: null, endsOn: null })}. ${standardEvent.note}`,
            };
          })}
        />
        <SwitchRow
          id="standard-activate"
          label="Switch them on now"
          description="Off: added for review first, since active events change reorder suggestions."
          checked={activate}
          onCheckedChange={setActivate}
          disabled={standard.isPending}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={standard.isPending}>
            {standard.isPending ? "Adding…" : "Add the events"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type DatesTarget = { cycle: string; startsOn: string; endsOn: string; note: string };

/** Confirms or changes one cycle's dates (after the moon sighting, or this year's Puja). */
export function ConfirmDatesDialog({
  event,
  target,
  onClose,
}: {
  event: { id: string; name: string; recurrence: ForecastEventRecurrence };
  target: DatesTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        {target ? (
          <ConfirmDatesForm key={target.cycle} event={event} target={target} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDatesForm({
  event,
  target,
  onClose,
}: {
  event: { id: string; name: string; recurrence: ForecastEventRecurrence };
  target: DatesTarget;
  onClose: () => void;
}) {
  const [form, setForm] = useState(target);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const { confirm } = useCalendarMutation();
  const problem = datesProblem(form.startsOn, form.endsOn);
  const submit = (submitted: FormEvent<HTMLFormElement>) => {
    submitted.preventDefault();
    setTried(true);
    if (problem) return;
    setError(null);
    setFieldErrors({});
    confirm.mutate(
      {
        id: event.id,
        cycle: target.cycle,
        body: {
          startsOn: form.startsOn,
          endsOn: form.endsOn,
          note: form.note.trim() === "" ? null : form.note.trim(),
        },
      },
      {
        onSuccess: () => {
          toast.success(
            `${event.name} ${cycleText(target.cycle, event.recurrence)}: dates confirmed`,
          );
          onClose();
        },
        onError: (caught) => {
          setFieldErrors(fieldErrorsOf(caught));
          setError(errorText(caught));
        },
      },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>
          Confirm the dates: {event.name} {cycleText(target.cycle, event.recurrence)}
        </DialogTitle>
        <DialogDescription>
          The forecast uses these days instead of the expected ones, with the same build-up and
          wind-down.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          id="dates-starts"
          label="First day"
          required
          hint={
            target.cycle === "once" ? undefined : `In ${cycleText(target.cycle, event.recurrence)}.`
          }
          error={fieldErrors.startsOn}
        >
          <Input
            id="dates-starts"
            type="date"
            value={form.startsOn}
            onChange={(changed) => setForm({ ...form, startsOn: changed.target.value })}
          />
        </Field>
        <Field
          id="dates-ends"
          label="Last day"
          required
          error={tried ? (problem ?? fieldErrors.endsOn) : undefined}
        >
          <Input
            id="dates-ends"
            type="date"
            value={form.endsOn}
            onChange={(changed) => setForm({ ...form, endsOn: changed.target.value })}
          />
        </Field>
      </div>
      <Field id="dates-note" label="Note" hint="E.g. moon sighted on the evening of 29 Ramadan.">
        <Textarea
          id="dates-note"
          value={form.note}
          rows={2}
          onChange={(changed) => setForm({ ...form, note: changed.target.value })}
        />
      </Field>
      <FormError message={error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={confirm.isPending}>
          {confirm.isPending ? "Saving…" : "Confirm the dates"}
        </Button>
      </DialogFooter>
    </form>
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
