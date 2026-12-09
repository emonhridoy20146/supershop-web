"use client";

import {
  businessDateOf,
  KPI_BRANCH_SUBJECTS,
  KPI_KEY_KINDS,
  KPI_KEY_LABELS,
  KPI_PERIODS,
  KPI_STATUSES,
  KPI_SUBJECTS,
  uuidv7,
  type KpiProgressDto,
  type SupplierListItemDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Power, Target } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { searchSuppliers } from "@/features/procurement/api";
import { useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { PersonPicker, type PersonRef } from "@/features/workflow/people";
import { api } from "@/lib/api";
import { formatDate, formatPercent } from "@/lib/format";
import {
  emptyKpi,
  KPI_PERIOD_LABELS,
  KPI_STATUS_BADGES,
  KPI_SUBJECT_LABELS,
  kpiBody,
  kpiProblems,
  kpisFor,
  kpiSettings,
  progressWidth,
  settingsChanges,
  settingsProblems,
  subjectText,
  withSubject,
  type KpiForm,
  type KpiProblems,
  type KpiSettings,
} from "./kpi-model";
import { MeasureValue } from "./results";

export const KPIS = "/analytics/kpis";

const kpiKeys = {
  all: ["analytics", "kpis"] as const,
  list: (query: object) => ["analytics", "kpis", "list", query] as const,
  one: (id: string) => ["analytics", "kpis", "one", id] as const,
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Not saved. Try again.";
}

function StatusBadge({ progress }: { progress: KpiProgressDto }) {
  if (!progress.isActive) return <Badge tone="neutral">Off</Badge>;
  const badge = KPI_STATUS_BADGES[progress.status];
  return <Badge tone={badge.tone}>{badge.label}</Badge>;
}

function periodDates(progress: Pick<KpiProgressDto, "startsOn" | "endsOn">): string {
  return progress.startsOn === progress.endsOn
    ? formatDate(progress.startsOn)
    : `${formatDate(progress.startsOn)} – ${formatDate(progress.endsOn)}`;
}

function ProgressBar({ progress }: { progress: KpiProgressDto }) {
  return (
    <span className="flex min-w-32 items-center gap-2">
      <span className="h-2 flex-1 rounded-sm bg-muted" aria-hidden>
        <span
          className="block h-full rounded-sm bg-chart-1"
          // A dynamic chart size: the one place an inline style is allowed (05 §1).
          style={{ width: `${progressWidth(progress.progressBp)}%` }}
        />
      </span>
      <span className="w-14 text-right tabular-nums">
        {progress.progressBp === null ? "—" : formatPercent(progress.progressBp)}
      </span>
    </span>
  );
}

const columns: ColumnDef<KpiProgressDto>[] = [
  {
    id: "kpi",
    header: "Target",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{KPI_KEY_LABELS[row.original.kpi]}</span>
        <span className="text-xs text-muted-foreground">{subjectText(row.original)}</span>
      </span>
    ),
    meta: {
      label: "Target",
      csv: (row) => `${KPI_KEY_LABELS[row.kpi]} · ${subjectText(row)}`,
    },
  },
  {
    id: "period",
    header: "Period",
    cell: ({ row }) => periodDates(row.original),
    meta: { label: "Period", lowPriority: true, csv: (row) => `${row.startsOn} ${row.endsOn}` },
  },
  {
    id: "target",
    header: "Aim",
    cell: ({ row }) => <MeasureValue kind={row.original.kind} value={row.original.target} />,
    meta: { label: "Aim", align: "right", csv: (row) => String(row.target) },
  },
  {
    id: "actual",
    header: "So far",
    cell: ({ row }) => <MeasureValue kind={row.original.kind} value={row.original.actual} />,
    meta: { label: "So far", align: "right", csv: (row) => String(row.actual) },
  },
  {
    id: "progress",
    header: "Progress",
    cell: ({ row }) => <ProgressBar progress={row.original} />,
    meta: {
      label: "Progress",
      sortField: "progress",
      csv: (row) => (row.progressBp === null ? "" : formatPercent(row.progressBp)),
    },
  },
  {
    id: "pace",
    header: "Pace",
    cell: ({ row }) => (row.original.paceBp === null ? "—" : formatPercent(row.original.paceBp)),
    meta: {
      label: "Pace",
      align: "right",
      lowPriority: true,
      csv: (row) => (row.paceBp === null ? "" : formatPercent(row.paceBp)),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge progress={row.original} />,
    meta: {
      label: "Status",
      sortField: "status",
      csv: (row) => KPI_STATUS_BADGES[row.status].label,
    },
  },
];

/** BIZ-10: targets for the business, branches, categories, staff, suppliers and warehouses. */
export function KpiList() {
  const router = useRouter();
  const { me, can } = useSession();
  const screen = useListScreen<KpiProgressDto>({
    screen: "analytics.kpis",
    path: "/analytics/kpis",
    queryKey: (query) => kpiKeys.list(query),
    sort: "status",
    filters: { date: "", subject: "", branchId: "", status: "" },
  });
  const { state, update } = screen;
  const add = can("kpi.manage") ? (
    <Button asChild>
      <Link href={`${KPIS}/new`}>
        <Plus aria-hidden />
        New target
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="KPI targets"
        description="Targets for sales, margin, bills, basket and delivery, with progress so far. Totals are judged by pace (how much of the target is due by today); a target below its alert line notifies the manager once a day."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(`${KPIS}/${row.id}`)}
        caption="KPI targets"
        exportName="kpi-targets"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "subject",
                label: "For",
                value: state.filters.subject ?? "",
                options: [
                  { value: "", label: "Everyone" },
                  ...KPI_SUBJECTS.map((subject) => ({
                    value: subject,
                    label: KPI_SUBJECT_LABELS[subject],
                  })),
                ],
                onChange: (subject) => update({ subject }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Every status" },
                  ...KPI_STATUSES.map((status) => ({
                    value: status,
                    label: KPI_STATUS_BADGES[status].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every branch" },
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={
              <div className="flex items-center gap-2">
                <label htmlFor="kpi-date" className="text-sm text-muted-foreground">
                  On
                </label>
                <Input
                  id="kpi-date"
                  type="date"
                  className="w-40"
                  value={state.filters.date ?? ""}
                  onChange={(event) => update({ date: event.target.value })}
                />
                {screen.savedViews}
              </div>
            }
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{KPI_KEY_LABELS[row.kpi]}</span>
              <StatusBadge progress={row} />
            </div>
            <span className="text-sm text-muted-foreground">
              {subjectText(row)} · {periodDates(row)}
            </span>
            <ProgressBar progress={row} />
          </div>
        )}
        empty={
          <EmptyState
            icon={Target}
            title={screen.filtered ? "No targets match" : "No targets for today"}
            description={
              screen.filtered
                ? "Try other filters or another day."
                : "Set monthly sales, margin or basket targets for the business, a branch or a cashier."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

// The new-target form ---------------------------------------------------------------------------

const SUBJECT_PICK_LABELS: Readonly<Record<KpiForm["subject"], string>> = {
  business: "Business",
  branch: "Branch",
  category: "Category",
  staff: "Staff member",
  supplier: "Supplier",
  warehouse: "Warehouse",
};

function SubjectPicker({
  form,
  onChange,
  error,
}: {
  form: KpiForm;
  onChange: (form: KpiForm) => void;
  error: string | undefined;
}) {
  const branches = useAllBranches("active");
  const categories = useAllCategories();
  const [person, setPerson] = useState<PersonRef | null>(null);
  const [supplier, setSupplier] = useState<SupplierListItemDto | null>(null);
  if (form.subject === "business") return null;
  const label = SUBJECT_PICK_LABELS[form.subject];
  const pick = (subjectId: string, subjectName: string) =>
    onChange({ ...form, subjectId, subjectName });
  const all = branches.data ?? [];
  const control = {
    branch: (
      <SelectControl
        id="kpi-subject"
        value={form.subjectId}
        onChange={(id) => pick(id, all.find((branch) => branch.id === id)?.name ?? "")}
        placeholder={branches.isPending ? "Loading…" : "Choose a branch"}
        options={all
          .filter((branch) => branch.type !== "warehouse")
          .map((branch) => ({ value: branch.id, label: `${branch.code} · ${branch.name}` }))}
      />
    ),
    warehouse: (
      <SelectControl
        id="kpi-subject"
        value={form.subjectId}
        onChange={(id) => pick(id, all.find((branch) => branch.id === id)?.name ?? "")}
        placeholder={branches.isPending ? "Loading…" : "Choose a warehouse"}
        options={all
          .filter((branch) => branch.type === "warehouse")
          .map((branch) => ({ value: branch.id, label: `${branch.code} · ${branch.name}` }))}
      />
    ),
    category: (
      <SelectControl
        id="kpi-subject"
        value={form.subjectId}
        onChange={(id) => pick(id, "")}
        placeholder={categories.isPending ? "Loading…" : "Choose a category"}
        options={categoryOptions(categories.data ?? [])}
      />
    ),
    staff: (
      <PersonPicker
        id="kpi-subject"
        value={person}
        invalid={error !== undefined}
        onChange={(value) => {
          setPerson(value);
          pick(value?.id ?? "", value?.name ?? "");
        }}
      />
    ),
    supplier: (
      <EntityPicker<SupplierListItemDto>
        id="kpi-subject"
        value={supplier}
        invalid={error !== undefined}
        onChange={(value) => {
          setSupplier(value);
          pick(value?.id ?? "", value?.name ?? "");
        }}
        search={searchSuppliers}
        getKey={(value) => value.id}
        renderOption={(value) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{value.name}</span>
            <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
          </span>
        )}
        renderValue={(value) => value.name}
        placeholder="Search suppliers"
        queryKey={["procurement", "suppliers", "search"]}
      />
    ),
  }[form.subject];
  return (
    <Field id="kpi-subject" label={label} required error={error}>
      {control}
    </Field>
  );
}

function TargetInput({
  id,
  kpi,
  value,
  onChange,
}: {
  id: string;
  kpi: KpiForm["kpi"];
  value: Pick<KpiForm, "target" | "targetPaisa">;
  onChange: (value: Pick<KpiForm, "target" | "targetPaisa">) => void;
}) {
  if (KPI_KEY_KINDS[kpi] === "money")
    return (
      <MoneyInput
        id={id}
        value={value.targetPaisa}
        onChange={(targetPaisa) => onChange({ ...value, targetPaisa })}
      />
    );
  return (
    <Input
      id={id}
      inputMode="decimal"
      value={value.target}
      onChange={(event) => onChange({ ...value, target: event.target.value })}
    />
  );
}

const TARGET_HINTS: Readonly<Record<string, string>> = {
  money: "In taka.",
  percent_bp: "A percentage, e.g. 18 or 97.5.",
  int: "A whole number.",
  qty: "Per bill, e.g. 4.5.",
};

function KpiFields({
  form,
  onChange,
  problems,
  showProblems,
}: {
  form: KpiForm;
  onChange: (form: KpiForm) => void;
  problems: KpiProblems;
  showProblems: boolean;
}) {
  const { me } = useSession();
  const shown = (key: keyof KpiProblems) => (showProblems ? problems[key] : undefined);
  return (
    <>
      <FormSection title="Who and what">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="kpi-for" label="For" required>
            <SelectControl
              id="kpi-for"
              value={form.subject}
              onChange={(next) =>
                onChange(
                  withSubject(
                    form,
                    KPI_SUBJECTS.find((subject) => subject === next) ?? form.subject,
                  ),
                )
              }
              placeholder="Choose who"
              options={KPI_SUBJECTS.map((subject) => ({
                value: subject,
                label: KPI_SUBJECT_LABELS[subject],
              }))}
            />
          </Field>
          <SubjectPicker
            key={form.subject}
            form={form}
            onChange={onChange}
            error={shown("subjectId")}
          />
          {KPI_BRANCH_SUBJECTS.includes(form.subject) ? (
            <Field
              id="kpi-branch"
              label="Count sales at"
              hint="Leave on every branch to count them all."
            >
              <SelectControl
                id="kpi-branch"
                value={form.branchId}
                onChange={(branchId) => onChange({ ...form, branchId })}
                placeholder="Every branch"
                noneLabel="Every branch"
                options={me.branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              />
            </Field>
          ) : null}
          <Field id="kpi-kpi" label="Measure" required>
            <SelectControl
              id="kpi-kpi"
              value={form.kpi}
              onChange={(next) =>
                onChange({
                  ...form,
                  kpi: kpisFor(form.subject).find((kpi) => kpi === next) ?? form.kpi,
                  target: "",
                  targetPaisa: null,
                })
              }
              placeholder="Choose a measure"
              options={kpisFor(form.subject).map((kpi) => ({
                value: kpi,
                label: KPI_KEY_LABELS[kpi],
              }))}
            />
          </Field>
        </div>
      </FormSection>
      <FormSection title="Target">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="kpi-period" label="Period" required>
            <SelectControl
              id="kpi-period"
              value={form.period}
              onChange={(next) =>
                onChange({
                  ...form,
                  period: KPI_PERIODS.find((period) => period === next) ?? form.period,
                })
              }
              placeholder="Choose a period"
              options={KPI_PERIODS.map((period) => ({
                value: period,
                label: KPI_PERIOD_LABELS[period],
              }))}
            />
          </Field>
          <Field
            id="kpi-period-of"
            label="Which one"
            required
            hint="Any day in it: the target covers the whole period."
          >
            <Input
              id="kpi-period-of"
              type="date"
              value={form.periodOf}
              onChange={(event) => onChange({ ...form, periodOf: event.target.value })}
            />
          </Field>
          <Field
            id="kpi-target"
            label={`Target: ${KPI_KEY_LABELS[form.kpi]}`}
            required
            hint={TARGET_HINTS[KPI_KEY_KINDS[form.kpi]]}
            error={shown("target")}
          >
            <TargetInput
              id="kpi-target"
              kpi={form.kpi}
              value={form}
              onChange={(value) => onChange({ ...form, ...value })}
            />
          </Field>
          <Field
            id="kpi-alert"
            label="Alert below (%)"
            required
            hint="Notify when it falls below this share of where it should be."
            error={shown("alertBelow")}
          >
            <Input
              id="kpi-alert"
              inputMode="decimal"
              value={form.alertBelow}
              onChange={(event) => onChange({ ...form, alertBelow: event.target.value })}
            />
          </Field>
        </div>
        <SwitchRow
          id="kpi-active"
          label="Active"
          description="Off keeps the target but sends no alerts."
          checked={form.isActive}
          onCheckedChange={(isActive) => onChange({ ...form, isActive })}
        />
      </FormSection>
    </>
  );
}

function useKpiMutation() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: kpiKeys.all });
  return {
    create: useMutation({
      mutationFn: (body: object) => api.post<KpiProgressDto>("/analytics/kpis", body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: object }) =>
        api.patch<KpiProgressDto>(`/analytics/kpis/${encodeURIComponent(id)}`, body),
      onSuccess: refresh,
    }),
  };
}

export function KpiNew() {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const [form, setForm] = useState(() => emptyKpi(businessDateOf(new Date())));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { create } = useKpiMutation();
  const problems = kpiProblems(form);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setError(null);
    create.mutate(kpiBody(id, form), {
      onSuccess: (saved) => {
        toast.success(`Target set: ${KPI_KEY_LABELS[saved.kpi]}`);
        router.push(`${KPIS}/${saved.id}`);
      },
      onError: (caught) => setError(errorText(caught)),
    });
  };
  return (
    <>
      <PageHeader
        title="New KPI target"
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "KPI targets", href: KPIS },
          { label: "New" },
        ]}
        description="One target for one measure over one period."
      />
      <FormLayout
        onSubmit={submit}
        dirty
        pending={create.isPending}
        submitLabel="Set the target"
        onCancel={() => router.push(KPIS)}
        error={<FormError message={error} />}
      >
        <KpiFields form={form} onChange={setForm} problems={problems} showProblems={tried} />
      </FormLayout>
    </>
  );
}

// One target ------------------------------------------------------------------------------------

function KpiSettingsForm({ progress }: { progress: KpiProgressDto }) {
  const saved = kpiSettings(progress);
  const [settings, setSettings] = useState<KpiSettings>(saved);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { update } = useKpiMutation();
  const problems = settingsProblems(progress.kpi, settings);
  const changes = settingsChanges(progress, settings);
  const dirty = Object.keys(changes).length > 0;
  const shown = (key: keyof KpiProblems) => (tried ? problems[key] : undefined);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0 || !dirty) return;
    setError(null);
    update.mutate(
      { id: progress.id, body: changes },
      {
        onSuccess: () => {
          setTried(false);
          toast.success("Saved");
        },
        onError: (caught) => setError(errorText(caught)),
      },
    );
  };
  return (
    <FormLayout
      onSubmit={submit}
      dirty={dirty}
      pending={update.isPending}
      submitLabel="Save changes"
      onCancel={dirty ? () => setSettings(saved) : undefined}
      error={<FormError message={error} />}
    >
      <FormSection title="Target">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            id="kpi-target"
            label={`Target: ${KPI_KEY_LABELS[progress.kpi]}`}
            required
            hint={TARGET_HINTS[progress.kind]}
            error={shown("target")}
          >
            <TargetInput
              id="kpi-target"
              kpi={progress.kpi}
              value={settings}
              onChange={(value) => setSettings({ ...settings, ...value })}
            />
          </Field>
          <Field id="kpi-alert" label="Alert below (%)" required error={shown("alertBelow")}>
            <Input
              id="kpi-alert"
              inputMode="decimal"
              value={settings.alertBelow}
              onChange={(event) => setSettings({ ...settings, alertBelow: event.target.value })}
            />
          </Field>
        </div>
        <SwitchRow
          id="kpi-active"
          label="Active"
          description="Off keeps the target but sends no alerts."
          checked={settings.isActive}
          onCheckedChange={(isActive) => setSettings({ ...settings, isActive })}
        />
      </FormSection>
    </FormLayout>
  );
}

function ProgressCard({ progress }: { progress: KpiProgressDto }) {
  return (
    <Card className="max-w-240">
      <CardHeader>
        <CardTitle>Progress</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ProgressBar progress={progress} />
        <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
          <dt className="text-muted-foreground">So far</dt>
          <dd>
            <MeasureValue kind={progress.kind} value={progress.actual} />
          </dd>
          <dt className="text-muted-foreground">Target</dt>
          <dd>
            <MeasureValue kind={progress.kind} value={progress.target} />
          </dd>
          <dt className="text-muted-foreground">Pace</dt>
          <dd>
            {progress.paceBp === null
              ? "Not a running total: judged on the figure itself"
              : `${formatPercent(progress.paceBp)} of what is due by today`}
          </dd>
          <dt className="text-muted-foreground">Alert below</dt>
          <dd>{formatPercent(progress.alertBelowBp)}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}

export function KpiPage({ id }: { id: string }) {
  const { can } = useSession();
  const target = useQuery({
    queryKey: kpiKeys.one(id),
    queryFn: () => api.get<KpiProgressDto>(`/analytics/kpis/${encodeURIComponent(id)}`),
  });
  const { update } = useKpiMutation();
  if (target.isPending) return <PageSkeleton rows={8} />;
  if (target.isError)
    return <ErrorState error={target.error} onRetry={() => void target.refetch()} />;
  const data = target.data;
  const canEdit = can("kpi.manage");
  const title = `${KPI_KEY_LABELS[data.kpi]}: ${subjectText(data)}`;
  return (
    <DocumentPage
      title={title}
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "KPI targets", href: KPIS },
        { label: KPI_KEY_LABELS[data.kpi] },
      ]}
      status={<StatusBadge progress={data} />}
      facts={[
        { label: "Period", value: periodDates(data) },
        { label: "Target", value: <MeasureValue kind={data.kind} value={data.target} /> },
        { label: "So far", value: <MeasureValue kind={data.kind} value={data.actual} /> },
        { label: "For", value: subjectText(data) },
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
        { value: "progress", label: "Progress", content: <ProgressCard progress={data} /> },
        ...(canEdit
          ? [
              {
                value: "settings",
                label: "Settings",
                content: (
                  <KpiSettingsForm
                    key={`${data.target}:${data.alertBelowBp}:${String(data.isActive)}`}
                    progress={data}
                  />
                ),
              },
            ]
          : []),
      ]}
      timeline={{ entityType: "kpi_target", entityId: data.id }}
    />
  );
}
