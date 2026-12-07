"use client";

import {
  BEAT_WEEKDAY_LABELS,
  BEAT_WEEKDAYS,
  paisa,
  uuidv7,
  VISIT_OUTCOME_LABELS,
  type BeatDto,
  type UserListItemDto,
  type VisitDto,
  type VisitOutcome,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, MapPinned, Pencil, Plus, Route, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { addressLine } from "@/features/store/address";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { b2bKeys, useB2bMutation, useBeat } from "./api";
import {
  addStop,
  beatBody,
  beatForm,
  beatProblems,
  emptyBeat,
  moveStop,
  toggleWeekday,
  weekdaysText,
  type BeatForm,
} from "./beat-model";
import { CompanyPicker } from "./doc-ui";
import { B2B_ROOT } from "./nav";

const BEATS = `${B2B_ROOT}/beats`;
const VISITS = `${B2B_ROOT}/visits`;
const USER_PICKER_SIZE = 20;
/** The latest visits a beat page shows; the Visits screen has them all. */
const BEAT_VISITS = 50;
/** Beats offered in the visits filter (the API pages at 100). */
const BEAT_CHOICES = 100;

const searchUsers = async (q: string) =>
  (
    await api.list<UserListItemDto>("/users", {
      query: { q, status: "active", pageSize: USER_PICKER_SIZE, sort: "name" },
    })
  ).data;

const OUTCOME_TONES: Readonly<Record<VisitOutcome, "success" | "info" | "neutral" | "warning">> = {
  order: "success",
  collection: "info",
  no_order: "neutral",
  closed: "warning",
  not_visited: "warning",
};

function OutcomeBadge({ outcome }: { outcome: VisitOutcome }) {
  return <Badge tone={OUTCOME_TONES[outcome]}>{VISIT_OUTCOME_LABELS[outcome]}</Badge>;
}

function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Off"}</Badge>;
}

const beatColumns: ColumnDef<BeatDto>[] = [
  {
    id: "name",
    header: "Beat",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Beat", sortField: "name", csv: (beat) => beat.name },
  },
  {
    id: "salesRep",
    header: "Sales rep",
    cell: ({ row }) => row.original.salesRep.name,
    meta: { label: "Sales rep", csv: (beat) => beat.salesRep.name },
  },
  {
    id: "weekdays",
    header: "Days",
    cell: ({ row }) => weekdaysText(row.original.weekdays),
    meta: { label: "Days", csv: (beat) => weekdaysText(beat.weekdays) },
  },
  {
    id: "customers",
    header: "Shops",
    cell: ({ row }) => row.original.customers.length,
    meta: { label: "Shops", align: "right", csv: (beat) => String(beat.customers.length) },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", lowPriority: true, csv: (beat) => beat.branch.name },
  },
  {
    id: "active",
    header: "Status",
    cell: ({ row }) => <ActiveBadge active={row.original.isActive} />,
    meta: { label: "Status", csv: (beat) => (beat.isActive ? "Active" : "Off") },
  },
];

/** B2B-06: the routes sales reps walk, each shop in visiting order on set days. */
export function BeatsList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<BeatDto>({
    screen: "b2b.beats",
    path: "/b2b/beats",
    queryKey: (query) => [...b2bKeys.beats, "list", query],
    sort: "name",
    filters: { weekday: "" },
  });
  const { state, update } = screen;
  const add = can("beat.manage") ? (
    <Button asChild>
      <Link href={`${BEATS}/new`}>
        <Plus aria-hidden />
        New beat
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Beats"
        description="A beat is the round of shops a sales rep visits on set days. The rep's phone shows the day's beats in order, with what each shop owes."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={beatColumns}
        getRowId={(beat) => beat.id}
        onOpen={(beat) => router.push(`${BEATS}/${beat.id}`)}
        caption="Beats"
        exportName="beats"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search beat or rep",
            }}
            filters={[
              {
                key: "weekday",
                label: "Day",
                value: state.filters.weekday ?? "",
                options: [
                  { value: "", label: "Any day" },
                  ...BEAT_WEEKDAYS.map((day) => ({ value: day, label: BEAT_WEEKDAY_LABELS[day] })),
                ],
                onChange: (weekday) => update({ weekday }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(beat) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{beat.name}</span>
              <ActiveBadge active={beat.isActive} />
            </div>
            <span className="text-sm text-muted-foreground">
              {beat.salesRep.name} · {weekdaysText(beat.weekdays)} · {beat.customers.length} shops
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Route}
            title={screen.filtered ? "No beats match" : "No beats yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Make a beat: the shops a rep visits, in order, on the days they go."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

function BeatFormView({ beat }: { beat?: BeatDto }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const branches = useAllBranches("active");
  const mutation = useB2bMutation<BeatDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<BeatForm>(
    beat ? beatForm(beat) : emptyBeat(activeBranch?.id ?? ""),
  );
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = beatProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<BeatForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    mutation.mutate(
      beat
        ? { method: "patch", path: `/b2b/beats/${beat.id}`, body: beatBody(form) }
        : { method: "post", path: "/b2b/beats", body: { id, ...beatBody(form) } },
      {
        onSuccess: (result) => {
          setSaved(true);
          toast.success(beat ? "Beat saved" : `Beat ${result.name} made`);
          router.push(`${BEATS}/${result.id}`);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel={beat ? "Save beat" : "Make beat"}
      onCancel={() => router.push(beat ? `${BEATS}/${beat.id}` : BEATS)}
      error={<FormError message={formError} />}
    >
      <FormSection title="Beat" description="Who walks it, from which branch, and on which days.">
        <Field id="beat-name" label="Name" required error={shown("name")}>
          <Input
            id="beat-name"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            aria-invalid={shown("name") ? true : undefined}
          />
        </Field>
        <Field id="beat-branch" label="Branch" required error={shown("branchId")}>
          <SelectControl
            id="beat-branch"
            value={form.branchId}
            onChange={(branchId) => set({ branchId })}
            placeholder="Choose the branch"
            options={(branches.data ?? []).map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
        <Field id="beat-rep" label="Sales rep" required error={shown("salesRepId")}>
          <EntityPicker<UserListItemDto>
            id="beat-rep"
            value={null}
            onChange={(user) => set({ salesRep: user ? { id: user.id, name: user.name } : null })}
            search={searchUsers}
            getKey={(user) => user.id}
            renderOption={(user) => user.name}
            renderValue={(user) => user.name}
            placeholder={form.salesRep?.name ?? "Choose the sales rep"}
            queryKey={["users", "search"]}
            invalid={Boolean(shown("salesRepId"))}
          />
        </Field>
        <fieldset className="flex flex-col gap-2 md:col-span-2">
          <legend className="text-sm font-medium">
            Days<span className="text-destructive-strong">*</span>
          </legend>
          <div className="flex flex-wrap gap-3">
            {BEAT_WEEKDAYS.map((day) => (
              <label key={day} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={form.weekdays.includes(day)}
                  onCheckedChange={(checked) =>
                    set({ weekdays: toggleWeekday(form.weekdays, day, checked === true) })
                  }
                />
                {BEAT_WEEKDAY_LABELS[day]}
              </label>
            ))}
          </div>
          {shown("weekdays") ? (
            <p className="text-xs font-medium text-destructive-strong">{shown("weekdays")}</p>
          ) : null}
        </fieldset>
      </FormSection>
      <FormSection
        title="Shops in visiting order"
        description="The rep's phone lists them in this order. Move a shop up or down to change the route."
      >
        <div className="flex flex-col gap-3 md:col-span-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="beat-add" className="text-sm font-medium">
              Add a shop
            </label>
            <CompanyPicker
              id="beat-add"
              value={null}
              onChange={(company) =>
                company ? set({ stops: addStop(form.stops, company) }) : undefined
              }
            />
          </div>
          {form.stops.length > 0 ? (
            <ol className="flex flex-col divide-y rounded-lg border" aria-label="Route">
              {form.stops.map((stop, index) => (
                <li key={stop.id} className="flex items-center gap-2 p-2 pl-3">
                  <span className="w-6 text-sm text-muted-foreground tabular-nums">
                    {index + 1}.
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{stop.legalName ?? stop.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{stop.code}</span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${stop.name} earlier`}
                    disabled={index === 0}
                    onClick={() => set({ stops: moveStop(form.stops, index, -1) })}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Move ${stop.name} later`}
                    disabled={index === form.stops.length - 1}
                    onClick={() => set({ stops: moveStop(form.stops, index, 1) })}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${stop.name}`}
                    onClick={() =>
                      set({ stops: form.stops.filter((entry) => entry.id !== stop.id) })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">
              No shops yet: the beat can be saved and filled later.
            </p>
          )}
        </div>
      </FormSection>
    </FormLayout>
  );
}

export function BeatNew() {
  return (
    <>
      <PageHeader
        title="New beat"
        breadcrumbs={[{ label: "Beats", href: BEATS }, { label: "New" }]}
      />
      <BeatFormView />
    </>
  );
}

export function BeatEdit({ id }: { id: string }) {
  const query = useBeat(id);
  const crumbs = [{ label: "Beats", href: BEATS }];
  if (!query.data)
    return (
      <>
        <PageHeader title="Edit beat" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Edit ${query.data.name}`}
        breadcrumbs={[
          ...crumbs,
          { label: query.data.name, href: `${BEATS}/${id}` },
          { label: "Edit" },
        ]}
      />
      <BeatFormView beat={query.data} />
    </>
  );
}

export function BeatPage({ id }: { id: string }) {
  const query = useBeat(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Beat" breadcrumbs={[{ label: "Beats", href: BEATS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <BeatDocument beat={query.data} />;
}

function BeatDocument({ beat }: { beat: BeatDto }) {
  const { can } = useSession();
  const manage = can("beat.manage");
  const mutation = useB2bMutation<BeatDto>();
  const toggle = () =>
    mutation.mutate(
      { method: "patch", path: `/b2b/beats/${beat.id}`, body: { isActive: !beat.isActive } },
      {
        onSuccess: () => toast.success(beat.isActive ? "Beat turned off" : "Beat turned on"),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const stops = [...beat.customers].sort((a, b) => a.position - b.position);
  return (
    <DocumentPage
      title={beat.name}
      breadcrumbs={[{ label: "Beats", href: BEATS }, { label: beat.name }]}
      status={<ActiveBadge active={beat.isActive} />}
      facts={[
        { label: "Sales rep", value: beat.salesRep.name },
        { label: "Days", value: weekdaysText(beat.weekdays) },
        { label: "Branch", value: beat.branch.name },
        { label: "Shops", value: String(stops.length) },
      ]}
      primaryAction={
        manage ? (
          <Button asChild>
            <Link href={`${BEATS}/${beat.id}/edit`}>
              <Pencil aria-hidden />
              Edit
            </Link>
          </Button>
        ) : undefined
      }
      actions={
        manage
          ? [
              {
                label: beat.isActive ? "Turn off" : "Turn on",
                destructive: beat.isActive,
                onSelect: toggle,
              },
            ]
          : []
      }
      tabs={[
        {
          value: "route",
          label: `Route (${stops.length})`,
          content:
            stops.length > 0 ? (
              <ol className="flex flex-col divide-y rounded-lg border" aria-label="Route">
                {stops.map((stop, index) => (
                  <li key={stop.id} className="flex gap-3 p-3">
                    <span className="w-6 text-sm text-muted-foreground tabular-nums">
                      {index + 1}.
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <Link
                        href={`${B2B_ROOT}/customers/${stop.id}`}
                        className="font-medium hover:underline"
                      >
                        {stop.legalName ?? stop.name}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        <span className="font-mono">{stop.code}</span>
                        {stop.address ? ` · ${addressLine(stop.address) ?? ""}` : ""}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState
                icon={Route}
                title="No shops on this beat"
                description="Edit the beat to add the shops the rep visits, in order."
              />
            ),
        },
        {
          value: "visits",
          label: "Visits",
          content: <BeatVisits beatId={beat.id} />,
        },
      ]}
      timeline={{ entityType: "beat", entityId: beat.id }}
    />
  );
}

function BeatVisits({ beatId }: { beatId: string }) {
  const visits = useQuery({
    queryKey: [...b2bKeys.beat(beatId), "visits"],
    queryFn: () =>
      api.get<VisitDto[]>("/b2b/visits", {
        query: { beatId, sort: "-visitedAt", pageSize: BEAT_VISITS },
      }),
  });
  if (visits.isPending) return <PageSkeleton rows={3} />;
  if (visits.isError)
    return <ErrorState error={visits.error} onRetry={() => void visits.refetch()} />;
  if (visits.data.length === 0)
    return (
      <EmptyState
        icon={MapPinned}
        title="No visits yet"
        description="Visits appear here as the rep records them on their phone."
      />
    );
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-lg border" aria-label="Visits on this beat">
        {visits.data.map((visit) => (
          <li key={visit.id} className="p-3">
            <VisitCard visit={visit} />
          </li>
        ))}
      </ul>
      <Link href={`${VISITS}?beatId=${beatId}`} className="text-sm text-primary hover:underline">
        All visits
      </Link>
    </div>
  );
}

function distanceText(visit: VisitDto) {
  if (visit.distanceM === null) return visit.location ? "Shop not pinned" : "No position";
  return `${Math.round(visit.distanceM)} m from the shop`;
}

const visitColumns: ColumnDef<VisitDto>[] = [
  {
    id: "visitedAt",
    header: "When",
    cell: ({ row }) => formatDateTime(row.original.visitedAt),
    meta: { label: "When", sortField: "visitedAt", csv: (visit) => visit.visitedAt },
  },
  {
    id: "customer",
    header: "Shop",
    cell: ({ row }) => row.original.customer.name,
    meta: { label: "Shop", csv: (visit) => visit.customer.name },
  },
  {
    id: "salesRep",
    header: "Rep",
    cell: ({ row }) => row.original.salesRep.name,
    meta: { label: "Rep", lowPriority: true, csv: (visit) => visit.salesRep.name },
  },
  {
    id: "outcome",
    header: "Outcome",
    cell: ({ row }) => <OutcomeBadge outcome={row.original.outcome} />,
    meta: { label: "Outcome", csv: (visit) => VISIT_OUTCOME_LABELS[visit.outcome] },
  },
  {
    id: "result",
    header: "Order or payment",
    cell: ({ row }) => <VisitResult visit={row.original} />,
    meta: {
      label: "Order or payment",
      csv: (visit) => visit.salesOrder?.number ?? visit.payment?.number ?? "",
    },
  },
  {
    id: "distance",
    header: "Where",
    cell: ({ row }) => distanceText(row.original),
    meta: { label: "Where", lowPriority: true, csv: (visit) => distanceText(visit) },
  },
];

function VisitResult({ visit }: { visit: VisitDto }) {
  if (visit.salesOrder)
    return (
      <span className="flex flex-wrap items-center gap-x-2">
        <Link
          href={`${B2B_ROOT}/orders/${visit.salesOrder.id}`}
          className="font-mono hover:underline"
        >
          {visit.salesOrder.number}
        </Link>
        <Money value={paisa(visit.salesOrder.totalPaisa)} />
      </span>
    );
  if (visit.payment)
    return (
      <span className="flex flex-wrap items-center gap-x-2">
        <span className="font-mono">{visit.payment.number}</span>
        <Money value={paisa(visit.payment.amountPaisa)} />
      </span>
    );
  return <span className="text-muted-foreground">{visit.note ?? "—"}</span>;
}

function VisitCard({ visit }: { visit: VisitDto }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <span className="font-medium">{visit.customer.name}</span>
        <OutcomeBadge outcome={visit.outcome} />
      </div>
      <span className="text-xs text-muted-foreground">
        {formatDateTime(visit.visitedAt)} · {visit.salesRep.name} · {distanceText(visit)}
      </span>
      <VisitResult visit={visit} />
    </div>
  );
}

/** B2B-07: every rep's visits, for the sales manager. */
export function VisitsList() {
  const screen = useListScreen<VisitDto>({
    screen: "b2b.visits",
    path: "/b2b/visits",
    queryKey: (query) => [...b2bKeys.beats, "visits", query],
    sort: "-visitedAt",
    filters: { from: "", to: "", beatId: "" },
  });
  const { state, update } = screen;
  const beats = useQuery({
    queryKey: [...b2bKeys.beats, "choices"],
    queryFn: () =>
      api.get<BeatDto[]>("/b2b/beats", { query: { pageSize: BEAT_CHOICES, sort: "name" } }),
  });
  return (
    <>
      <PageHeader
        title="Visits"
        description="What reps did at each shop: the order taken, the payment collected, or why not, with how far from the shop they were."
      />
      <DataTable
        {...screen.tableProps}
        columns={visitColumns}
        getRowId={(visit) => visit.id}
        caption="Visits"
        exportName="visits"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "beatId",
                label: "Beat",
                value: state.filters.beatId ?? "",
                options: [
                  { value: "", label: "Any beat" },
                  ...(beats.data ?? []).map((beat) => ({ value: beat.id, label: beat.name })),
                ],
                onChange: (beatId) => update({ beatId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(visit) => <VisitCard visit={visit} />}
        empty={
          <EmptyState
            icon={MapPinned}
            title={screen.filtered ? "No visits match" : "No visits yet"}
            description={
              screen.filtered
                ? "Try other dates or clear the filters."
                : "Reps record visits on their phone as they walk their beats."
            }
          />
        }
      />
    </>
  );
}
