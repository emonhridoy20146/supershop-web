"use client";

import {
  businessDateOf,
  FORECAST_EVENT_KIND_LABELS,
  FORECAST_EVENT_KINDS,
  uuidv7,
  type ForecastEventDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarRange, Plus, Power } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/categories";
import { useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate } from "@/lib/format";
import {
  FORECASTING,
  forecastKeys,
  useForecastEvent,
  useForecastEventMutation,
} from "./forecast-api";
import {
  emptyEvent,
  eventBody,
  eventChanges,
  eventForm,
  eventProblems,
  eventScope,
  upliftText,
  type EventForm,
  type EventProblems,
} from "./forecast-model";
import { MultiPick } from "./multi-pick";

export const EVENTS = "/analytics/events";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Not saved. Try again.";
}

function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Off"}</Badge>;
}

function dates(event: Pick<ForecastEventDto, "startsOn" | "endsOn">): string {
  return event.startsOn === event.endsOn
    ? formatDate(event.startsOn)
    : `${formatDate(event.startsOn)} to ${formatDate(event.endsOn)}`;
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
    header: "Days",
    cell: ({ row }) => dates(row.original),
    meta: {
      label: "Days",
      sortField: "startsOn",
      csv: (event) => `${event.startsOn} ${event.endsOn}`,
    },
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
        description="Eid, Puja, public holidays, campaigns and weather: days when demand differs from the usual. The forecast applies each active event to its branches and products."
        primaryAction={add}
      />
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
              {dates(event)} · <Uplift bp={event.upliftBp} />
            </span>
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
                : "Add Eid, Puja and other days that change demand, so the forecast and reorder suggestions expect them."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="event-starts" label="First day" required>
            <Input
              id="event-starts"
              type="date"
              value={form.startsOn}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, startsOn: event.target.value })}
            />
          </Field>
          <Field id="event-ends" label="Last day" required error={shown("endsOn")}>
            <Input
              id="event-ends"
              type="date"
              value={form.endsOn}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, endsOn: event.target.value })}
            />
          </Field>
        </div>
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
        { label: "Days", value: dates(data) },
        { label: "Kind", value: FORECAST_EVENT_KIND_LABELS[data.kind] },
        { label: "Demand", value: <Uplift bp={data.upliftBp} /> },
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
      ]}
      timeline={{ entityType: "forecast_event", entityId: data.id }}
    />
  );
}
