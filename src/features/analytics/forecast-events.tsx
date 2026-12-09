"use client";

import {
  FORECAST_EVENT_KIND_LABELS,
  FORECAST_EVENT_KINDS,
  STANDARD_FORECAST_EVENT_KEYS,
  STANDARD_FORECAST_EVENTS,
  type ForecastEventDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarDays, CalendarRange, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSession } from "@/features/auth/session";
import { CheckboxList, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { FORECASTING, forecastKeys, useCalendarMutation } from "./forecast-api";
import { eventScope, nextText, upliftText, whenText } from "./forecast-model";
import { ActiveBadge, errorText, EVENT_CALENDAR, EVENTS, Uplift } from "./forecast-event-parts";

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
