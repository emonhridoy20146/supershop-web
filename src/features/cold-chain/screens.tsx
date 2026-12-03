"use client";

import {
  businessDateOf,
  COLD_DEVIATION_KIND_LABELS,
  COLD_DEVIATION_KINDS,
  COLD_DEVIATION_SEVERITIES,
  COLD_DEVIATION_STATUSES,
  COLD_PRODUCT_ACTION_LABELS,
  COLD_PRODUCT_ACTIONS,
  COLD_UNIT_DEFAULT_RANGES,
  COLD_UNIT_KIND_LABELS,
  COLD_UNIT_KINDS,
  formatTemperature,
  uuidv7,
  type AdjustmentDto,
  type ColdChainDashboardDto,
  type ColdDeviationDto,
  type ColdProductAction,
  type ColdStockDocumentType,
  type ColdUnitDto,
  type ColdUnitKind,
  type DestructionDto,
  type DispatchCheckDto,
  type FileDto,
  type LogSheetDto,
  type TemperatureLogDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle,
  ClipboardCheck,
  LayoutDashboard,
  ListChecks,
  Pencil,
  Power,
  Printer,
  Refrigerator,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { Fact, FileLinks, ScansField } from "@/features/compliance/registers";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  coldKeys,
  LogReadingForm,
  TemperatureField,
  UnitStateBadge,
  useColdMutation,
} from "./components";
import {
  DEVIATION_STATUS,
  intervalText,
  parseTemperature,
  rangeText,
  SEVERITY,
  temperatureText,
  UNIT_STATE,
} from "./model";

const unitRoute = (id: string) => `/cold-chain/units/${id}`;
const deviationRoute = (id: string) => `/cold-chain/deviations/${id}`;
const today = () => businessDateOf(new Date());

/** CLD-01…03: the cold chain's sections. */
export function ColdChainNav() {
  const tabs: SectionTab[] = [
    {
      href: "/cold-chain",
      label: "Overview",
      icon: LayoutDashboard,
      match: (pathname) => pathname === "/cold-chain",
    },
    { href: "/cold-chain/units", label: "Units", icon: Refrigerator },
    { href: "/cold-chain/readings", label: "Readings", icon: Thermometer },
    { href: "/cold-chain/deviations", label: "Deviations", icon: AlertTriangle },
    { href: "/cold-chain/dispatch-checks", label: "Cool-box checks", icon: Truck },
  ];
  return <SectionTabs label="Cold chain" tabs={tabs} />;
}

function DeviationBadges({ data }: { data: ColdDeviationDto }) {
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={DEVIATION_STATUS[data.status].tone}>{DEVIATION_STATUS[data.status].label}</Badge>
      {data.status !== "resolved" ? (
        <Badge tone={SEVERITY[data.severity].tone}>{SEVERITY[data.severity].label}</Badge>
      ) : null}
      {data.escalatedAt && data.status === "open" ? (
        <Badge tone="destructive">Escalated</Badge>
      ) : null}
    </span>
  );
}

const reading = (deci: number | null) => (deci === null ? "—" : formatTemperature(deci));

// Overview ---------------------------------------------------------------------------------------

/** CLD-01/02: every unit's state now, the open deviations, and the last day's logging. */
export function ColdChainOverview() {
  const { can } = useSession();
  const [logging, setLogging] = useState<ColdUnitDto | null>(null);
  const dashboard = useQuery({
    queryKey: coldKeys.list("dashboard", {}),
    queryFn: () => api.get<ColdChainDashboardDto>("/cold-chain/dashboard"),
    refetchInterval: 60_000,
  });
  return (
    <>
      <PageHeader
        title="Cold chain"
        description="Chillers, freezers, cold rooms and delivery cool boxes: their temperature now, anything out of range, and the checks before cold goods leave. Refreshes every minute."
      />
      {dashboard.isPending ? (
        <PageSkeleton rows={3} />
      ) : dashboard.isError ? (
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="At a glance">
            {(
              [
                ["Out of range", dashboard.data.counts.out_of_range, "danger"],
                ["Reading overdue", dashboard.data.counts.overdue, "warn"],
                ["In range", dashboard.data.counts.ok, "plain"],
                ["No readings yet", dashboard.data.counts.no_readings, "plain"],
              ] as const
            ).map(([label, value, tone]) => (
              <li
                key={label}
                className={`flex flex-col gap-1 rounded-lg border p-4 ${
                  tone === "danger" && value > 0
                    ? "border-destructive/40 bg-destructive-soft"
                    : tone === "warn" && value > 0
                      ? "border-warning/50 bg-warning-soft"
                      : "bg-card"
                }`}
              >
                <span className="text-sm text-muted-foreground">{label}</span>
                <span className="text-2xl font-semibold tabular-nums">{value}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Last 24 hours: {dashboard.data.last24h.readings} readings,{" "}
            {dashboard.data.last24h.outOfRange} out of range ·{" "}
            {dashboard.data.dispatchChecks24h.total} cool-box checks,{" "}
            {dashboard.data.dispatchChecks24h.failed} failed.
          </p>
          <section className="flex flex-col gap-3" aria-labelledby="open-deviations-title">
            <h2 id="open-deviations-title" className="text-lg font-semibold">
              Open deviations
            </h2>
            {dashboard.data.openDeviations.length === 0 ? (
              <Alert tone="success" title="Nothing out of range" />
            ) : (
              <ul className="flex flex-col gap-2" aria-label="Open deviations">
                {dashboard.data.openDeviations.map((deviation) => (
                  <li key={deviation.id}>
                    <Link
                      href={deviationRoute(deviation.id)}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-card p-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="flex flex-col">
                        <span className="font-medium">
                          {deviation.unit.code} · {deviation.unit.name}:{" "}
                          {COLD_DEVIATION_KIND_LABELS[deviation.kind].toLowerCase()}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {deviation.branch.code} · since {formatDateTime(deviation.openedAt)}
                          {deviation.peakReadingDeci !== null
                            ? ` · peak ${formatTemperature(deviation.peakReadingDeci)}`
                            : ""}
                        </span>
                      </span>
                      <DeviationBadges data={deviation} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="flex flex-col gap-3" aria-labelledby="units-now-title">
            <h2 id="units-now-title" className="text-lg font-semibold">
              Units now
            </h2>
            {dashboard.data.units.length === 0 ? (
              <EmptyState
                icon={Refrigerator}
                title="No cold units"
                description="Register each chiller, freezer, cold room and cool box to log its temperature."
              />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Units now">
                {dashboard.data.units.map((unit) => (
                  <li key={unit.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                    <span className="flex items-start justify-between gap-2">
                      <Link
                        href={unitRoute(unit.id)}
                        className="font-medium underline-offset-2 hover:underline"
                      >
                        {unit.code} · {unit.name}
                      </Link>
                      <UnitStateBadge state={unit.state} />
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {COLD_UNIT_KIND_LABELS[unit.kind]} · {unit.branch.code}
                      {unit.location ? ` · ${unit.location}` : ""}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <span className="text-2xl font-semibold tabular-nums">
                        {unit.lastReading
                          ? formatTemperature(unit.lastReading.temperatureDeci)
                          : "—"}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {rangeText(unit.minTempDeci, unit.maxTempDeci)}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {unit.lastReading
                        ? `Read ${formatDateTime(unit.lastReading.readAt)} (${unit.lastReading.source})`
                        : "Never read"}
                      {unit.nextDueAt ? ` · next by ${formatDateTime(unit.nextDueAt)}` : ""}
                    </span>
                    {can("cold_chain.log") && unit.isActive ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="self-start"
                        onClick={() => setLogging(unit)}
                        aria-label={`Log a reading for ${unit.code}`}
                      >
                        <Thermometer aria-hidden />
                        Log a reading
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <Dialog
        open={logging !== null}
        onOpenChange={(open) => (open ? undefined : setLogging(null))}
      >
        <DialogContent>
          {logging ? <LogReadingForm unit={logging} onDone={() => setLogging(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Units ------------------------------------------------------------------------------------------

const unitColumns: ColumnDef<ColdUnitDto>[] = [
  {
    id: "code",
    header: "Unit",
    cell: ({ row }) => (
      <Link href={unitRoute(row.original.id)} className="flex min-w-36 flex-col hover:underline">
        <span className="font-medium">
          {row.original.code} · {row.original.name}
        </span>
        <span className="text-xs text-muted-foreground">
          {COLD_UNIT_KIND_LABELS[row.original.kind]}
        </span>
      </Link>
    ),
    meta: { label: "Unit", sortField: "code", csv: (row) => `${row.code} ${row.name}` },
  },
  {
    id: "branch",
    header: "Site",
    cell: ({ row }) =>
      `${row.original.branch.code}${row.original.location ? ` · ${row.original.location}` : ""}`,
    meta: { label: "Site", csv: (row) => row.branch.code },
  },
  {
    id: "range",
    header: "Safe range",
    cell: ({ row }) => rangeText(row.original.minTempDeci, row.original.maxTempDeci),
    meta: {
      label: "Safe range",
      lowPriority: true,
      csv: (row) => rangeText(row.minTempDeci, row.maxTempDeci),
    },
  },
  {
    id: "last",
    header: "Last reading",
    cell: ({ row }) =>
      row.original.lastReading
        ? `${formatTemperature(row.original.lastReading.temperatureDeci)} · ${formatDateTime(row.original.lastReading.readAt)}`
        : "—",
    meta: {
      label: "Last reading",
      csv: (row) => (row.lastReading ? temperatureText(row.lastReading.temperatureDeci) : ""),
    },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) => <UnitStateBadge state={row.original.state} />,
    meta: { label: "State", csv: (row) => UNIT_STATE[row.state].label },
  },
];

/** CLD-01: every chiller, freezer, cold room and cool box, with its range and state. */
export function ColdUnitsList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<ColdUnitDto>({
    screen: "cold-chain.units",
    path: "/cold-chain/units",
    queryKey: (query) => coldKeys.list("units", query),
    sort: "code",
    filters: { kind: "", branchId: "", active: "true" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Cold units"
        description="Each unit has a safe temperature range and how often it must be read. Sensors send readings by themselves; the rest are logged by hand."
        actions={
          can("cold_chain.manage")
            ? [
                {
                  label: "Add a unit",
                  icon: Refrigerator,
                  onSelect: () => router.push("/cold-chain/units/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={unitColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(unitRoute(row.id))}
        caption="Cold units"
        exportName="cold-units"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Any kind" },
                  ...COLD_UNIT_KINDS.map((kind) => ({
                    value: kind,
                    label: COLD_UNIT_KIND_LABELS[kind],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "branchId",
                label: "Site",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every site" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
              {
                key: "active",
                label: "Show",
                value: state.filters.active ?? "true",
                options: [
                  { value: "true", label: "In use" },
                  { value: "false", label: "Not in use" },
                  { value: "all", label: "All" },
                ],
                onChange: (active) => update({ active }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">
                {row.code} · {row.name}
              </span>
              <UnitStateBadge state={row.state} />
            </div>
            <span className="text-sm">
              {COLD_UNIT_KIND_LABELS[row.kind]} · {row.branch.code}
            </span>
            <span className="text-sm text-muted-foreground">
              {row.lastReading ? formatTemperature(row.lastReading.temperatureDeci) : "No reading"}{" "}
              · {rangeText(row.minTempDeci, row.maxTempDeci)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Refrigerator}
            title={screen.filtered ? "No units match" : "No cold units"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add each chiller, freezer, cold room and delivery cool box."
            }
          />
        }
      />
    </>
  );
}

/** CLD-01: register a unit; its kind suggests the usual safe range. */
export function ColdUnitNew() {
  const router = useRouter();
  const mutation = useColdMutation<ColdUnitDto>();
  const branches = useAllBranches("active");
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<ColdUnitKind | "">("");
  const [name, setName] = useState("");
  const [minText, setMinText] = useState("");
  const [maxText, setMaxText] = useState("");
  const [sensorId, setSensorId] = useState("");
  const [interval, setInterval] = useState("240");
  const [delay, setDelay] = useState("0");
  const [location, setLocation] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clear = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  return (
    <>
      <PageHeader
        title="Add a cold unit"
        breadcrumbs={[{ label: "Units", href: "/cold-chain/units" }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(branchId || code || kind)}
        pending={mutation.isPending}
        submitLabel="Add unit"
        onCancel={() => router.push("/cold-chain/units")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!branchId) problems.branchId = "Choose the site";
          if (!code.trim()) problems.code = "Give it a short code, e.g. CH-01";
          if (!kind) problems.kind = "Choose the kind";
          if (!name.trim()) problems.name = "Give it a name";
          const min = parseTemperature(minText);
          const max = parseTemperature(maxText);
          if ("error" in min) problems.minTempDeci = min.error;
          if ("error" in max) problems.maxTempDeci = max.error;
          if ("deci" in min && "deci" in max && max.deci <= min.deci)
            problems.maxTempDeci = "The highest must be above the lowest";
          if (!/^\d+$/.test(interval) || Number(interval) < 5 || Number(interval) > 1440)
            problems.logIntervalMinutes = "5 to 1,440 minutes";
          if (!/^\d+$/.test(delay) || Number(delay) > 240)
            problems.alertDelayMinutes = "0 to 240 minutes";
          if (Object.keys(problems).length > 0 || !("deci" in min) || !("deci" in max))
            return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              method: "post",
              path: "/cold-chain/units",
              body: {
                id,
                branchId,
                code: code.trim(),
                kind,
                name: name.trim(),
                minTempDeci: min.deci,
                maxTempDeci: max.deci,
                sensorId: sensorId.trim() || null,
                logIntervalMinutes: Number(interval),
                alertDelayMinutes: Number(delay),
                location: location.trim() || null,
                note: null,
              },
            },
            {
              onSuccess: (created) => {
                toast.success(`${created.code} added`);
                router.push(unitRoute(created.id));
              },
              onError: (failure) => {
                const fields: Record<string, string> = {};
                if (failure instanceof ApiError)
                  for (const issue of failure.fieldErrors) fields[issue.path] ??= issue.message;
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection title="The unit">
          <Field id="unit-branch" label="Site" required error={errors.branchId || undefined}>
            <SelectControl
              id="unit-branch"
              value={branchId}
              onChange={(value) => {
                setBranchId(value);
                clear("branchId");
              }}
              placeholder={branches.isPending ? "Loading…" : "Choose"}
              invalid={Boolean(errors.branchId)}
              describedById={errors.branchId ? "unit-branch-error" : undefined}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          <Field id="unit-kind" label="Kind" required error={errors.kind || undefined}>
            <SelectControl
              id="unit-kind"
              value={kind}
              onChange={(value) => {
                const next = value as ColdUnitKind;
                setKind(next);
                const range = COLD_UNIT_DEFAULT_RANGES[next];
                setMinText(temperatureText(range.minDeci));
                setMaxText(temperatureText(range.maxDeci));
                if (!name) setName(COLD_UNIT_KIND_LABELS[next]);
                clear("kind");
              }}
              placeholder="Choose"
              invalid={Boolean(errors.kind)}
              describedById={errors.kind ? "unit-kind-error" : undefined}
              options={COLD_UNIT_KINDS.map((value) => ({
                value,
                label: COLD_UNIT_KIND_LABELS[value],
              }))}
            />
          </Field>
          <Field id="unit-code" label="Code" required error={errors.code || undefined}>
            <Input
              {...describedBy("unit-code", errors.code || undefined)}
              value={code}
              maxLength={30}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => {
                setCode(event.target.value);
                clear("code");
              }}
            />
          </Field>
          <Field id="unit-name" label="Name" required error={errors.name || undefined}>
            <Input
              {...describedBy("unit-name", errors.name || undefined)}
              value={name}
              maxLength={80}
              onChange={(event) => {
                setName(event.target.value);
                clear("name");
              }}
            />
          </Field>
          <Field id="unit-location" label="Where it stands" hint="E.g. Dairy aisle">
            <Input
              id="unit-location"
              value={location}
              maxLength={120}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
        </FormSection>
        <FormSection
          title="Safe range and logging"
          description="The kind suggests the usual range; change it for what this unit holds."
        >
          <TemperatureField
            id="unit-min"
            label="Lowest safe"
            required
            error={errors.minTempDeci || undefined}
            text={minText}
            onText={(value) => {
              setMinText(value);
              clear("minTempDeci");
            }}
          />
          <TemperatureField
            id="unit-max"
            label="Highest safe"
            required
            error={errors.maxTempDeci || undefined}
            text={maxText}
            onText={(value) => {
              setMaxText(value);
              clear("maxTempDeci");
            }}
          />
          <Field
            id="unit-interval"
            label="Read at least every (minutes)"
            required
            error={errors.logIntervalMinutes || undefined}
          >
            <Input
              {...describedBy("unit-interval", errors.logIntervalMinutes || undefined)}
              inputMode="numeric"
              value={interval}
              onChange={(event) => {
                setInterval(event.target.value);
                clear("logIntervalMinutes");
              }}
            />
          </Field>
          <Field
            id="unit-sensor"
            label="Sensor id"
            hint="The logger's id its gateway reports under; empty for logging by hand"
          >
            <Input
              id="unit-sensor"
              value={sensorId}
              maxLength={80}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => setSensorId(event.target.value)}
            />
          </Field>
          <Field
            id="unit-delay"
            label="Sensor alert after (minutes)"
            hint="How long a sensor may read out of range (door opening, defrost) before it counts"
            error={errors.alertDelayMinutes || undefined}
          >
            <Input
              {...describedBy("unit-delay", errors.alertDelayMinutes || undefined)}
              inputMode="numeric"
              value={delay}
              onChange={(event) => {
                setDelay(event.target.value);
                clear("alertDelayMinutes");
              }}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** CLD-01: one unit — state, readings, the day's log sheet, deviations; log, edit, retire. */
export function ColdUnitPage({ id }: { id: string }) {
  const { can } = useSession();
  const [dialog, setDialog] = useState<"log" | "edit" | null>(null);
  const mutation = useColdMutation<ColdUnitDto>();
  const unit = useQuery({
    queryKey: coldKeys.one("units", id),
    queryFn: () => api.get<ColdUnitDto>(`/cold-chain/units/${id}`),
  });
  const crumbs = [{ label: "Units", href: "/cold-chain/units" }];
  if (unit.isPending || unit.isError)
    return (
      <>
        <PageHeader title="Cold unit" breadcrumbs={crumbs} />
        {unit.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={unit.error} onRetry={() => void unit.refetch()} />
        )}
      </>
    );
  const data = unit.data;
  const manage = can("cold_chain.manage");
  return (
    <>
      <DocumentPage
        title={`${data.code} · ${data.name}`}
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={<UnitStateBadge state={data.state} />}
        facts={[
          { label: "Kind", value: COLD_UNIT_KIND_LABELS[data.kind] },
          {
            label: "Site",
            value: `${data.branch.code}${data.location ? ` · ${data.location}` : ""}`,
          },
          { label: "Safe range", value: rangeText(data.minTempDeci, data.maxTempDeci) },
          {
            label: "Last reading",
            value: data.lastReading
              ? `${formatTemperature(data.lastReading.temperatureDeci)} · ${formatDateTime(data.lastReading.readAt)}`
              : "None yet",
          },
        ]}
        primaryAction={
          can("cold_chain.log") && data.isActive ? (
            <Button onClick={() => setDialog("log")}>
              <Thermometer aria-hidden />
              Log a reading
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                { label: "Change settings", icon: Pencil, onSelect: () => setDialog("edit") },
                {
                  label: data.isActive ? "Take out of use" : "Put back in use",
                  icon: Power,
                  destructive: data.isActive,
                  onSelect: () =>
                    mutation.mutate(
                      {
                        method: "patch",
                        path: `/cold-chain/units/${data.id}`,
                        body: { isActive: !data.isActive },
                      },
                      {
                        onSuccess: () =>
                          toast.success(data.isActive ? "Taken out of use" : "Back in use"),
                        onError: (failure) => toast.error(errorMessage(failure)),
                      },
                    ),
                },
              ]
            : []
        }
        tabs={[
          { value: "sheet", label: "Log sheet", content: <LogSheet unit={data} /> },
          {
            value: "readings",
            label: "Readings",
            content: (
              <ReadingsTable fixed={{ unitId: data.id }} screen={`cold-chain.unit-readings`} />
            ),
          },
          {
            value: "settings",
            label: "Settings",
            content: (
              <dl className="grid max-w-2xl gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                <Fact label="Read">{intervalText(data.logIntervalMinutes)}</Fact>
                <Fact label="Sensor">{data.sensorId ?? "Logged by hand"}</Fact>
                <Fact label="Sensor alert after">
                  {data.alertDelayMinutes === 0
                    ? "At once"
                    : `${data.alertDelayMinutes} minutes out of range`}
                </Fact>
                <Fact label="Open deviations">{String(data.openDeviationCount)}</Fact>
                {data.note ? <Fact label="Note">{data.note}</Fact> : null}
              </dl>
            ),
          },
        ]}
        timeline={{ entityType: "cold_unit", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? undefined : setDialog(null))}>
        <DialogContent>
          {dialog === "log" ? (
            <LogReadingForm unit={data} onDone={() => setDialog(null)} />
          ) : dialog === "edit" ? (
            <UnitSettingsForm unit={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function UnitSettingsForm({ unit, onDone }: { unit: ColdUnitDto; onDone: () => void }) {
  const mutation = useColdMutation<ColdUnitDto>();
  const [name, setName] = useState(unit.name);
  const [minText, setMinText] = useState(temperatureText(unit.minTempDeci));
  const [maxText, setMaxText] = useState(temperatureText(unit.maxTempDeci));
  const [interval, setInterval] = useState(String(unit.logIntervalMinutes));
  const [sensorId, setSensorId] = useState(unit.sensorId ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const min = parseTemperature(minText);
        const max = parseTemperature(maxText);
        if ("error" in min) return setProblem(`Lowest: ${min.error}`);
        if ("error" in max) return setProblem(`Highest: ${max.error}`);
        if (max.deci <= min.deci) return setProblem("The highest must be above the lowest");
        if (!/^\d+$/.test(interval) || Number(interval) < 5 || Number(interval) > 1440)
          return setProblem("Read every 5 to 1,440 minutes");
        setProblem(null);
        mutation.mutate(
          {
            method: "patch",
            path: `/cold-chain/units/${unit.id}`,
            body: {
              name: name.trim(),
              minTempDeci: min.deci,
              maxTempDeci: max.deci,
              logIntervalMinutes: Number(interval),
              sensorId: sensorId.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success("Settings saved");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change {unit.code}</DialogTitle>
        <DialogDescription>A new range applies to readings from now on.</DialogDescription>
      </DialogHeader>
      <Field id="edit-name" label="Name" required>
        <Input
          id="edit-name"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <TemperatureField
          id="edit-min"
          label="Lowest safe"
          required
          text={minText}
          onText={setMinText}
        />
        <TemperatureField
          id="edit-max"
          label="Highest safe"
          required
          text={maxText}
          onText={setMaxText}
        />
        <Field id="edit-interval" label="Read every (minutes)" required>
          <Input
            id="edit-interval"
            inputMode="numeric"
            value={interval}
            onChange={(event) => setInterval(event.target.value)}
          />
        </Field>
        <Field id="edit-sensor" label="Sensor id">
          <Input
            id="edit-sensor"
            value={sensorId}
            maxLength={80}
            className="font-mono"
            onChange={(event) => setSensorId(event.target.value)}
          />
        </Field>
      </div>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/** CLD-01: the HACCP-style daily sheet — every reading, the gaps, the deviations; printable. */
function LogSheet({ unit }: { unit: ColdUnitDto }) {
  const [date, setDate] = useState(today);
  const sheet = useQuery({
    queryKey: coldKeys.list("log-sheet", { unitId: unit.id, date }),
    queryFn: () =>
      api.get<LogSheetDto>(`/cold-chain/units/${unit.id}/log-sheet`, { query: { date } }),
    enabled: Boolean(date),
  });
  return (
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sheet-date">Day</Label>
          <Input
            id="sheet-date"
            type="date"
            value={date}
            max={today()}
            onChange={(event) => setDate(event.target.value)}
            className="w-44"
          />
        </div>
        <Button variant="outline" onClick={() => window.print()} disabled={!sheet.isSuccess}>
          <Printer aria-hidden />
          Print the sheet
        </Button>
      </div>
      {sheet.isPending ? (
        <PageSkeleton rows={3} />
      ) : sheet.isError ? (
        <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} />
      ) : (
        <>
          <LogSheetBody unit={unit} sheet={sheet.data} />
          <PrintRoot page="A4" margin="10mm">
            <LogSheetBody unit={unit} sheet={sheet.data} />
          </PrintRoot>
        </>
      )}
    </div>
  );
}

function LogSheetBody({ unit, sheet }: { unit: ColdUnitDto; sheet: LogSheetDto }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">
          Temperature log · {unit.code} {unit.name} · {formatDate(sheet.date)}
        </h2>
        <p className="text-sm text-muted-foreground">
          {unit.branch.code} · {unit.branch.name} · safe{" "}
          {rangeText(unit.minTempDeci, unit.maxTempDeci)} · lowest {reading(sheet.minDeci)} ·
          highest {reading(sheet.maxDeci)} · {sheet.outOfRangeCount} out of range
        </p>
      </div>
      {sheet.readings.length === 0 ? (
        <p className="text-sm text-muted-foreground">No readings this day.</p>
      ) : (
        <div
          role="region"
          aria-label="Readings, scrolls sideways"
          tabIndex={0}
          className="overflow-x-auto rounded-lg border bg-card focus-visible:outline-2 focus-visible:outline-ring"
        >
          <table className="w-full text-sm">
            <caption className="sr-only">Readings</caption>
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-4 py-2 font-medium">
                  Time
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Temperature
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  By
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Note
                </th>
              </tr>
            </thead>
            <tbody>
              {sheet.readings.map((entry) => (
                <tr key={entry.id} className="border-b last:border-0">
                  <td className="px-4 py-2 whitespace-nowrap">{formatDateTime(entry.readAt)}</td>
                  <td
                    className={`px-4 py-2 text-right font-medium tabular-nums ${entry.breach ? "text-destructive-strong" : ""}`}
                  >
                    {formatTemperature(entry.temperatureDeci)}
                    {entry.breach
                      ? entry.breach === "too_warm"
                        ? " (too warm)"
                        : " (too cold)"
                      : ""}
                  </td>
                  <td className="px-4 py-2">
                    {entry.source === "sensor" ? "Sensor" : (entry.recordedBy?.name ?? "—")}
                  </td>
                  <td className="px-4 py-2">{entry.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {sheet.gaps.length > 0 ? (
        <p className="text-sm text-warning-strong">
          Not read for longer than {intervalText(unit.logIntervalMinutes).replace("every ", "")}:{" "}
          {sheet.gaps
            .map((gap) => `${formatDateTime(gap.from)} – ${formatDateTime(gap.to)}`)
            .join("; ")}
        </p>
      ) : null}
      {sheet.deviations.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm" aria-label="Deviations this day">
          {sheet.deviations.map((deviation) => (
            <li key={deviation.id}>
              <Link href={deviationRoute(deviation.id)} className="underline underline-offset-2">
                {deviation.number}
              </Link>{" "}
              {COLD_DEVIATION_KIND_LABELS[deviation.kind]} ·{" "}
              {DEVIATION_STATUS[deviation.status].label}
              {deviation.correctiveAction ? ` · ${deviation.correctiveAction}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// Readings ---------------------------------------------------------------------------------------

const readingColumns: ColumnDef<TemperatureLogDto>[] = [
  {
    id: "readAt",
    header: "When",
    cell: ({ row }) => formatDateTime(row.original.readAt),
    meta: { label: "When", sortField: "readAt", csv: (row) => row.readAt },
  },
  {
    id: "unit",
    header: "Unit",
    cell: ({ row }) => (
      <Link href={unitRoute(row.original.unit.id)} className="hover:underline">
        {row.original.unit.code} · {row.original.unit.name}
      </Link>
    ),
    meta: { label: "Unit", csv: (row) => row.unit.code },
  },
  {
    id: "temperature",
    header: "Temperature",
    cell: ({ row }) => (
      <span className={row.original.breach ? "font-medium text-destructive-strong" : ""}>
        {formatTemperature(row.original.temperatureDeci)}
      </span>
    ),
    meta: {
      label: "Temperature",
      align: "right",
      csv: (row) => temperatureText(row.temperatureDeci),
    },
  },
  {
    id: "state",
    header: "Range",
    cell: ({ row }) =>
      row.original.breach ? (
        <Badge tone="destructive">
          {row.original.breach === "too_warm" ? "Too warm" : "Too cold"}
        </Badge>
      ) : (
        <Badge tone="success">In range</Badge>
      ),
    meta: { label: "Range", csv: (row) => row.breach ?? "ok" },
  },
  {
    id: "by",
    header: "By",
    cell: ({ row }) =>
      row.original.source === "sensor" ? "Sensor" : (row.original.recordedBy?.name ?? "—"),
    meta: { label: "By", lowPriority: true, csv: (row) => row.source },
  },
];

function ReadingsTable({ fixed, screen: key }: { fixed?: { unitId: string }; screen: string }) {
  const screen = useListScreen<TemperatureLogDto>({
    screen: key,
    path: "/cold-chain/readings",
    queryKey: (query) => coldKeys.list("readings", { ...query, ...fixed }),
    sort: "-readAt",
    filters: { outOfRange: "", source: "", ...(fixed ?? {}) },
  });
  const { state, update } = screen;
  return (
    <DataTable
      {...screen.tableProps}
      columns={readingColumns}
      getRowId={(row) => row.id}
      caption="Temperature readings"
      exportName="temperature-readings"
      toolbar={
        <FilterBar
          filters={[
            {
              key: "outOfRange",
              label: "Range",
              value: state.filters.outOfRange ?? "",
              options: [
                { value: "", label: "All readings" },
                { value: "true", label: "Out of range only" },
              ],
              onChange: (outOfRange) => update({ outOfRange }),
            },
            {
              key: "source",
              label: "Source",
              value: state.filters.source ?? "",
              options: [
                { value: "", label: "By hand and sensors" },
                { value: "manual", label: "By hand" },
                { value: "sensor", label: "Sensors" },
              ],
              onChange: (source) => update({ source }),
            },
          ]}
          activeCount={screen.activeCount}
          onClear={screen.clearFilters}
          extra={screen.savedViews}
        />
      }
      renderCard={(row) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">
              {row.unit.code} · {row.unit.name}
            </span>
            <span
              className={`font-semibold tabular-nums ${row.breach ? "text-destructive-strong" : ""}`}
            >
              {formatTemperature(row.temperatureDeci)}
            </span>
          </div>
          <span className="text-sm text-muted-foreground">
            {formatDateTime(row.readAt)} ·{" "}
            {row.source === "sensor" ? "Sensor" : (row.recordedBy?.name ?? "")}
          </span>
        </div>
      )}
      empty={
        <EmptyState
          icon={Thermometer}
          title={screen.filtered ? "No readings match" : "No readings yet"}
          description={
            screen.filtered
              ? "Try other filters or clear them."
              : "Readings logged by hand or sent by sensors appear here."
          }
        />
      }
    />
  );
}

/** CLD-01: every temperature reading, by hand and from sensors. */
export function ReadingsList() {
  return (
    <>
      <PageHeader
        title="Temperature readings"
        description="Every reading logged by hand or sent by a sensor, with whether it was in range."
      />
      <ReadingsTable screen="cold-chain.readings" />
    </>
  );
}

// Deviations -------------------------------------------------------------------------------------

const deviationColumns: ColumnDef<ColdDeviationDto>[] = [
  {
    id: "openedAt",
    header: "Deviation",
    cell: ({ row }) => (
      <Link
        href={deviationRoute(row.original.id)}
        className="flex min-w-36 flex-col hover:underline"
      >
        <span className="font-medium">
          {row.original.number} · {COLD_DEVIATION_KIND_LABELS[row.original.kind]}
        </span>
        <span className="text-xs text-muted-foreground">
          {formatDateTime(row.original.openedAt)}
        </span>
      </Link>
    ),
    meta: { label: "Deviation", sortField: "openedAt", csv: (row) => row.number },
  },
  {
    id: "unit",
    header: "Unit",
    cell: ({ row }) => `${row.original.unit.code} · ${row.original.branch.code}`,
    meta: { label: "Unit", csv: (row) => row.unit.code },
  },
  {
    id: "peak",
    header: "Peak",
    cell: ({ row }) => reading(row.original.peakReadingDeci),
    meta: {
      label: "Peak",
      align: "right",
      csv: (row) => (row.peakReadingDeci === null ? "" : temperatureText(row.peakReadingDeci)),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <DeviationBadges data={row.original} />,
    meta: { label: "Status", csv: (row) => DEVIATION_STATUS[row.status].label },
  },
];

/** CLD-02: out-of-range spells and missed logs, until each is resolved with what was done. */
export function DeviationsList() {
  const router = useRouter();
  const screen = useListScreen<ColdDeviationDto>({
    screen: "cold-chain.deviations",
    path: "/cold-chain/deviations",
    queryKey: (query) => coldKeys.list("deviations", query),
    sort: "-openedAt",
    filters: { status: "unresolved", kind: "", severity: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Deviations"
        description="A deviation opens when a unit goes out of range or a reading is missed. The person on duty acknowledges it; a manager records what was done to the unit and to the goods."
      />
      <DataTable
        {...screen.tableProps}
        columns={deviationColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(deviationRoute(row.id))}
        caption="Deviations"
        exportName="cold-deviations"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  { value: "unresolved", label: "Not resolved" },
                  ...COLD_DEVIATION_STATUSES.map((status) => ({
                    value: status,
                    label: DEVIATION_STATUS[status].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Any kind" },
                  ...COLD_DEVIATION_KINDS.map((kind) => ({
                    value: kind,
                    label: COLD_DEVIATION_KIND_LABELS[kind],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "severity",
                label: "Severity",
                value: state.filters.severity ?? "",
                options: [
                  { value: "", label: "Any severity" },
                  ...COLD_DEVIATION_SEVERITIES.map((value) => ({
                    value,
                    label: SEVERITY[value].label,
                  })),
                ],
                onChange: (severity) => update({ severity }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">
                {row.unit.code}: {COLD_DEVIATION_KIND_LABELS[row.kind]}
              </span>
              <DeviationBadges data={row} />
            </div>
            <span className="text-sm text-muted-foreground">
              {row.number} · {formatDateTime(row.openedAt)}
              {row.peakReadingDeci !== null
                ? ` · peak ${formatTemperature(row.peakReadingDeci)}`
                : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldCheck}
            title={screen.filtered ? "No deviations match" : "No deviations"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Every unit has stayed in range."
            }
          />
        }
      />
    </>
  );
}

/** CLD-02: one deviation — what happened, acknowledge it, resolve it with the corrective action. */
export function DeviationPage({ id }: { id: string }) {
  const { can, canAny } = useSession();
  const [dialog, setDialog] = useState<"ack" | "resolve" | null>(null);
  const item = useQuery({
    queryKey: coldKeys.one("deviations", id),
    queryFn: () => api.get<ColdDeviationDto>(`/cold-chain/deviations/${id}`),
  });
  const crumbs = [{ label: "Deviations", href: "/cold-chain/deviations" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Deviation" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const canAck = data.status === "open" && canAny("cold_chain.log", "cold_chain.manage");
  const canResolve = data.status !== "resolved" && can("cold_chain.manage");
  const stillOut = data.backInRangeAt === null && data.kind !== "missed_log";
  return (
    <>
      <DocumentPage
        title={`${data.unit.code}: ${COLD_DEVIATION_KIND_LABELS[data.kind]}`}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<DeviationBadges data={data} />}
        facts={[
          {
            label: "Unit",
            value: (
              <Link href={unitRoute(data.unit.id)} className="underline underline-offset-2">
                {data.unit.code} · {data.unit.name}
              </Link>
            ),
          },
          { label: "Site", value: `${data.branch.code} · ${data.branch.name}` },
          { label: "Safe range", value: rangeText(data.minTempDeci, data.maxTempDeci) },
          { label: "Opened", value: formatDateTime(data.openedAt) },
        ]}
        primaryAction={
          canResolve && !stillOut ? (
            <Button onClick={() => setDialog("resolve")}>
              <ClipboardCheck aria-hidden />
              Resolve
            </Button>
          ) : canAck ? (
            <Button onClick={() => setDialog("ack")}>
              <ListChecks aria-hidden />
              Acknowledge
            </Button>
          ) : undefined
        }
        actions={
          canAck && canResolve && !stillOut
            ? [{ label: "Acknowledge", icon: ListChecks, onSelect: () => setDialog("ack") }]
            : []
        }
        tabs={[
          {
            value: "deviation",
            label: "Deviation",
            content: (
              <div className="flex max-w-2xl flex-col gap-4">
                {stillOut && data.status !== "resolved" ? (
                  <Alert tone="warning" title="Still out of range">
                    It can be resolved once a reading is back in range.
                  </Alert>
                ) : null}
                <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                  <Fact label="First reading">{reading(data.firstReadingDeci)}</Fact>
                  <Fact label="Furthest reading">{reading(data.peakReadingDeci)}</Fact>
                  <Fact label="Readings while out">{String(data.readingCount)}</Fact>
                  <Fact label="Back in range">
                    {data.backInRangeAt ? formatDateTime(data.backInRangeAt) : "Not yet"}
                  </Fact>
                  <Fact label="Escalated">
                    {data.escalatedAt ? formatDateTime(data.escalatedAt) : "No"}
                  </Fact>
                  <Fact label="Acknowledged">
                    {data.acknowledgedAt
                      ? `${formatDateTime(data.acknowledgedAt)}${data.acknowledgedBy ? ` by ${data.acknowledgedBy.name}` : ""}${data.acknowledgeNote ? `: ${data.acknowledgeNote}` : ""}`
                      : "Not yet"}
                  </Fact>
                </dl>
                {data.status === "resolved" ? (
                  <section className="flex flex-col gap-2" aria-labelledby="resolution-title">
                    <h2 id="resolution-title" className="font-semibold">
                      Resolution
                    </h2>
                    <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                      <Fact label="Corrective action">{data.correctiveAction ?? "—"}</Fact>
                      <Fact label="Root cause">{data.rootCause ?? "—"}</Fact>
                      <Fact label="The goods">
                        {data.productAction ? COLD_PRODUCT_ACTION_LABELS[data.productAction] : "—"}
                      </Fact>
                      {data.stockDocument ? (
                        <Fact label="Written off by">
                          <Link
                            href={
                              data.stockDocument.type === "adjustment"
                                ? `/inventory/adjustments/${data.stockDocument.id}`
                                : `/inventory/destructions/${data.stockDocument.id}`
                            }
                            className="underline underline-offset-2"
                          >
                            {data.stockDocument.number ?? data.stockDocument.type}
                          </Link>
                        </Fact>
                      ) : null}
                      <Fact label="Resolved">
                        {data.resolvedAt
                          ? `${formatDateTime(data.resolvedAt)}${data.resolvedBy ? ` by ${data.resolvedBy.name}` : ""}`
                          : "—"}
                      </Fact>
                    </dl>
                    <FileLinks fileIds={data.fileIds} />
                  </section>
                ) : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "cold_deviation", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? undefined : setDialog(null))}>
        <DialogContent className="sm:max-w-xl">
          {dialog === "ack" ? (
            <AcknowledgeForm data={data} onDone={() => setDialog(null)} />
          ) : dialog === "resolve" ? (
            <ResolveForm data={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AcknowledgeForm({ data, onDone }: { data: ColdDeviationDto; onDone: () => void }) {
  const mutation = useColdMutation();
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "post",
            path: `/cold-chain/deviations/${data.id}/acknowledge`,
            body: { note: note.trim() || null },
          },
          {
            onSuccess: () => {
              toast.success("Acknowledged");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Acknowledge {data.number}</DialogTitle>
        <DialogDescription>
          You have seen it and are dealing with it; it stops escalating. Say what you are doing.
        </DialogDescription>
      </DialogHeader>
      <Field id="ack-note" label="What you are doing" hint="Optional">
        <Textarea
          id="ack-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Acknowledge
        </Button>
      </DialogFooter>
    </form>
  );
}

function ResolveForm({ data, onDone }: { data: ColdDeviationDto; onDone: () => void }) {
  const mutation = useColdMutation();
  const [action, setAction] = useState("");
  const [cause, setCause] = useState("");
  const [product, setProduct] = useState<ColdProductAction | "">("");
  const [docType, setDocType] = useState<ColdStockDocumentType>("destruction");
  const [docId, setDocId] = useState("");
  const [files, setFiles] = useState<FileDto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const discarded = product === "discarded";
  const docs = useQuery({
    queryKey: coldKeys.list("stock-docs", { type: docType, branchId: data.branch.id }),
    queryFn: async () => {
      const path = docType === "adjustment" ? "/adjustments" : "/destructions";
      const page = await api.list<AdjustmentDto | DestructionDto>(path, {
        branchId: data.branch.id,
        query: { pageSize: 50, sort: "-businessDate" },
      });
      return page.data.filter((doc) => doc.status !== "rejected");
    },
    enabled: discarded,
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!action.trim()) problems.correctiveAction = "Say what was done to the unit";
        if (!product) problems.productAction = "Say what happened to the goods";
        if (discarded && !docId) problems.stockDocument = "Choose the write-off";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        mutation.mutate(
          {
            method: "post",
            path: `/cold-chain/deviations/${data.id}/resolve`,
            body: {
              correctiveAction: action.trim(),
              rootCause: cause.trim() || null,
              productAction: product,
              stockDocument: discarded ? { type: docType, id: docId } : null,
              fileIds: files.map((file) => file.id),
            },
          },
          {
            onSuccess: () => {
              toast.success(`${data.number} resolved`);
              onDone();
            },
            onError: (failure) =>
              setErrors({
                form:
                  failure instanceof ApiError && failure.rule === "COLD_CHAIN_STATE"
                    ? "The unit is still out of range: log a reading in range first"
                    : errorMessage(failure),
              }),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Resolve {data.number}</DialogTitle>
        <DialogDescription>
          The corrective-action record: what was done to the unit, why it happened, and what became
          of the goods.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="resolve-action"
        label="What was done to the unit"
        required
        error={errors.correctiveAction}
      >
        <Textarea
          {...describedBy("resolve-action", errors.correctiveAction)}
          value={action}
          maxLength={1000}
          onChange={(event) => setAction(event.target.value)}
        />
      </Field>
      <Field id="resolve-cause" label="Why it happened" hint="Optional">
        <Input
          id="resolve-cause"
          value={cause}
          maxLength={500}
          onChange={(event) => setCause(event.target.value)}
        />
      </Field>
      <Field id="resolve-product" label="The goods in it" required error={errors.productAction}>
        <SelectControl
          id="resolve-product"
          value={product}
          onChange={(value) => setProduct(value as ColdProductAction)}
          placeholder="Choose"
          invalid={Boolean(errors.productAction)}
          describedById={errors.productAction ? "resolve-product-error" : undefined}
          options={COLD_PRODUCT_ACTIONS.map((value) => ({
            value,
            label: COLD_PRODUCT_ACTION_LABELS[value],
          }))}
        />
      </Field>
      {discarded ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="resolve-doc-type" label="Written off by">
            <SelectControl
              id="resolve-doc-type"
              value={docType}
              onChange={(value) => {
                setDocType(value as ColdStockDocumentType);
                setDocId("");
              }}
              placeholder="Choose"
              options={[
                { value: "destruction", label: "A destruction" },
                { value: "adjustment", label: "A stock adjustment" },
              ]}
            />
          </Field>
          <Field id="resolve-doc" label="Document" required error={errors.stockDocument}>
            <SelectControl
              id="resolve-doc"
              value={docId}
              onChange={setDocId}
              placeholder={docs.isPending ? "Loading…" : "Choose"}
              invalid={Boolean(errors.stockDocument)}
              describedById={errors.stockDocument ? "resolve-doc-error" : undefined}
              options={(docs.data ?? []).map((doc) => ({
                value: doc.id,
                label: `${doc.number ?? "Draft"}${doc.businessDate ? ` · ${formatDate(doc.businessDate)}` : ""}`,
              }))}
            />
          </Field>
        </div>
      ) : null}
      <ScansField files={files} onChange={setFiles} />
      {errors.form ? <FormError message={errors.form} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Resolve
        </Button>
      </DialogFooter>
    </form>
  );
}

// Dispatch checks --------------------------------------------------------------------------------

const checkColumns: ColumnDef<DispatchCheckDto>[] = [
  {
    id: "checkedAt",
    header: "Checked",
    cell: ({ row }) => formatDateTime(row.original.checkedAt),
    meta: { label: "Checked", sortField: "checkedAt", csv: (row) => row.checkedAt },
  },
  {
    id: "order",
    header: "Order",
    cell: ({ row }) => (
      <Link href={`/online-orders/${row.original.orderId}`} className="font-mono hover:underline">
        {row.original.orderNumber}
      </Link>
    ),
    meta: { label: "Order", csv: (row) => row.orderNumber },
  },
  {
    id: "box",
    header: "Box",
    cell: ({ row }) =>
      `${row.original.condition === "frozen" ? "Frozen" : "Chilled"} · ${formatTemperature(row.original.temperatureDeci)}${row.original.unit ? ` · ${row.original.unit.code}` : ""}`,
    meta: {
      label: "Box",
      csv: (row) => `${row.condition} ${temperatureText(row.temperatureDeci)}`,
    },
  },
  {
    id: "by",
    header: "By",
    cell: ({ row }) => row.original.checkedBy?.name ?? "—",
    meta: { label: "By", lowPriority: true, csv: (row) => row.checkedBy?.name ?? "" },
  },
  {
    id: "passed",
    header: "Result",
    cell: ({ row }) =>
      row.original.passed ? (
        <Badge tone="success">Passed</Badge>
      ) : (
        <Badge tone="destructive">Failed</Badge>
      ),
    meta: { label: "Result", csv: (row) => (row.passed ? "passed" : "failed") },
  },
];

/** CLD-03: every cool box checked before a delivery left, and whether it passed. */
export function DispatchChecksList() {
  const screen = useListScreen<DispatchCheckDto>({
    screen: "cold-chain.dispatch-checks",
    path: "/cold-chain/dispatch-checks",
    queryKey: (query) => coldKeys.list("dispatch-checks", query),
    sort: "-checkedAt",
    filters: { passed: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Cool-box checks"
        description="Before an order with chilled or frozen goods leaves, the box is checked. Record checks from the order page or the rider's screen."
      />
      <DataTable
        {...screen.tableProps}
        columns={checkColumns}
        getRowId={(row) => row.id}
        caption="Cool-box checks"
        exportName="cool-box-checks"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "passed",
                label: "Result",
                value: state.filters.passed ?? "",
                options: [
                  { value: "", label: "Passed or failed" },
                  { value: "true", label: "Passed" },
                  { value: "false", label: "Failed" },
                ],
                onChange: (passed) => update({ passed }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.orderNumber}</span>
              {row.passed ? (
                <Badge tone="success">Passed</Badge>
              ) : (
                <Badge tone="destructive">Failed</Badge>
              )}
            </div>
            <span className="text-sm">
              {row.condition === "frozen" ? "Frozen" : "Chilled"} ·{" "}
              {formatTemperature(row.temperatureDeci)}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDateTime(row.checkedAt)}
              {row.checkedBy ? ` · ${row.checkedBy.name}` : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Snowflake}
            title={screen.filtered ? "No checks match" : "No cool-box checks yet"}
            description={
              screen.filtered
                ? "Try another result or clear the filter."
                : "Checks recorded before cold orders leave appear here."
            }
          />
        }
      />
    </>
  );
}
