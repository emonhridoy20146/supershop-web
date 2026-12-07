"use client";

import {
  ANALYTICS_CHANNEL_LABELS,
  ANALYTICS_DATASET_LABELS,
  ANALYTICS_DIMENSION_LABELS,
  ANALYTICS_PERIOD_LABELS,
  ANALYTICS_PERIODS,
  ANALYTICS_FREQUENCIES,
  analyticsPeriodRange,
  businessDateOf,
  measureDefinition,
  uuidv7,
  type AnalyticsRunStatus,
  type AnalyticsSavedQuery,
  type AnalyticsScheduleDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarClock, ExternalLink, MailCheck, Plus, Power, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate, formatDateTime } from "@/lib/format";
import { analyticsKeys, useSchedule, useScheduleMutation, useScheduleRuns } from "./api";
import {
  emptySchedule,
  firstRunPreview,
  FREQUENCY_LABELS,
  LAST_MONTH_DAY,
  MAX_RECIPIENTS,
  recipientsOf,
  scheduleBody,
  scheduleChanges,
  scheduleForm,
  scheduleProblems,
  timingText,
  WEEKDAY_NAMES,
  type ScheduleForm,
} from "./schedule-model";
import {
  parseWorkspace,
  savedQueryOf,
  workspaceFromSaved,
  workspaceParams,
  type WorkspaceParams,
} from "./workspace-model";

export const SCHEDULES = "/analytics/schedules";

const RUN_TONES: Readonly<Record<AnalyticsRunStatus, "success" | "destructive" | "neutral">> = {
  sent: "success",
  failed: "destructive",
  skipped: "neutral",
};
const RUN_LABELS: Readonly<Record<AnalyticsRunStatus, string>> = {
  sent: "Sent",
  failed: "Failed",
  skipped: "Skipped",
};

function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? "Active" : "Off"}</Badge>;
}

function LastRun({ schedule }: { schedule: AnalyticsScheduleDto }) {
  if (!schedule.lastRun) return <span className="text-muted-foreground">Not sent yet</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge tone={RUN_TONES[schedule.lastRun.status]}>{RUN_LABELS[schedule.lastRun.status]}</Badge>
      {formatDate(schedule.lastRun.runOn)}
    </span>
  );
}

const columns: ColumnDef<AnalyticsScheduleDto>[] = [
  {
    id: "name",
    header: "Email",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Email", sortField: "name", csv: (schedule) => schedule.name },
  },
  {
    id: "timing",
    header: "When",
    cell: ({ row }) => timingText(row.original),
    meta: { label: "When", csv: (schedule) => timingText(schedule) },
  },
  {
    id: "period",
    header: "Covers",
    cell: ({ row }) => ANALYTICS_PERIOD_LABELS[row.original.period],
    meta: { label: "Covers", csv: (schedule) => ANALYTICS_PERIOD_LABELS[schedule.period] },
  },
  {
    id: "nextRunOn",
    header: "Next",
    cell: ({ row }) => (row.original.isActive ? formatDate(row.original.nextRunOn) : "—"),
    meta: { label: "Next", sortField: "nextRunOn", csv: (schedule) => schedule.nextRunOn },
  },
  {
    id: "recipients",
    header: "To",
    cell: ({ row }) => `${row.original.recipients.length} people`,
    meta: {
      label: "To",
      lowPriority: true,
      csv: (schedule) => schedule.recipients.join(" "),
    },
  },
  {
    id: "lastRun",
    header: "Last",
    cell: ({ row }) => <LastRun schedule={row.original} />,
    meta: { label: "Last", lowPriority: true, csv: (schedule) => schedule.lastRun?.status ?? "" },
  },
  {
    id: "owner",
    header: "Owner",
    cell: ({ row }) => row.original.owner.name,
    meta: { label: "Owner", lowPriority: true, csv: (schedule) => schedule.owner.name },
  },
  {
    id: "active",
    header: "Status",
    cell: ({ row }) => <ActiveBadge active={row.original.isActive} />,
    meta: { label: "Status", csv: (schedule) => (schedule.isActive ? "Active" : "Off") },
  },
];

/** BIZ-02: analytics questions e-mailed as spreadsheets on a schedule. */
export function SchedulesList() {
  const router = useRouter();
  const screen = useListScreen<AnalyticsScheduleDto>({
    screen: "analytics.schedules",
    path: "/analytics/schedules",
    queryKey: (query) => analyticsKeys.schedules(query),
    sort: "name",
    filters: { active: "", mine: "" },
  });
  const { state, update } = screen;
  const add = (
    <Button asChild>
      <Link href="/analytics">
        <Plus aria-hidden />
        New scheduled email
      </Link>
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Scheduled emails"
        description="Questions from the workspace sent as an Excel file on set days, covering whole finished days. Start one from the workspace with “Email this on a schedule”."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(schedule) => schedule.id}
        onOpen={(schedule) => router.push(`${SCHEDULES}/${schedule.id}`)}
        caption="Scheduled emails"
        exportName="scheduled-emails"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search emails",
            }}
            filters={[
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
              {
                key: "mine",
                label: "Owner",
                value: state.filters.mine ?? "",
                options: [
                  { value: "", label: "Everyone's" },
                  { value: "true", label: "Mine" },
                ],
                onChange: (mine) => update({ mine }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(schedule) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{schedule.name}</span>
              <ActiveBadge active={schedule.isActive} />
            </div>
            <span className="text-sm text-muted-foreground">
              {timingText(schedule)} · {ANALYTICS_PERIOD_LABELS[schedule.period]}
            </span>
            <span className="text-sm text-muted-foreground">
              {schedule.isActive ? `Next ${formatDate(schedule.nextRunOn)}` : "Off"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={CalendarClock}
            title={screen.filtered ? "No scheduled emails match" : "No scheduled emails yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Ask a question in the workspace, then choose “Email this on a schedule”."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

/** What a stored question asks, in words. */
function QuestionSummary({ query }: { query: AnalyticsSavedQuery }) {
  const { me } = useSession();
  const branchNames = (query.filters.branchIds ?? []).map(
    (id) => me.branches.find((branch) => branch.id === id)?.name ?? "a branch",
  );
  const counted = (list: readonly string[] | undefined, one: string, many: string) =>
    list && list.length > 0 ? [`${list.length} ${list.length === 1 ? one : many}`] : [];
  const filters = [
    ...(branchNames.length > 0 ? [branchNames.join(", ")] : []),
    ...counted(query.filters.regionIds, "region", "regions"),
    ...counted(query.filters.categoryIds, "category", "categories"),
    ...counted(query.filters.brandIds, "brand", "brands"),
    ...counted(query.filters.variantIds, "product", "products"),
    ...(query.filters.channels ?? []).map((channel) => ANALYTICS_CHANNEL_LABELS[channel]),
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
      <dt className="text-muted-foreground">Looks at</dt>
      <dd>{ANALYTICS_DATASET_LABELS[query.dataset]}</dd>
      <dt className="text-muted-foreground">Measures</dt>
      <dd>
        {query.measures
          .map((measure) => measureDefinition(query.dataset, measure)?.label ?? measure)
          .join(", ")}
      </dd>
      <dt className="text-muted-foreground">Rows by</dt>
      <dd>
        {query.dimensions.length > 0
          ? query.dimensions.map((dimension) => ANALYTICS_DIMENSION_LABELS[dimension]).join(", ")
          : "The whole period on one line"}
      </dd>
      <dt className="text-muted-foreground">Filters</dt>
      <dd>{filters.length > 0 ? filters.join(" · ") : "None: every branch and product"}</dd>
    </dl>
  );
}

function ScheduleFields({
  form,
  onChange,
  problems,
  showProblems,
}: {
  form: ScheduleForm;
  onChange: (next: ScheduleForm) => void;
  problems: ReturnType<typeof scheduleProblems>;
  showProblems: boolean;
}) {
  const today = businessDateOf(new Date());
  const preview = firstRunPreview(form, today);
  const shown = (key: keyof typeof problems) => (showProblems ? problems[key] : undefined);
  const count = recipientsOf(form.recipients).length;
  return (
    <>
      <FormSection title="Email">
        <Field id="schedule-name" label="Name" required error={shown("name")}>
          <Input
            id="schedule-name"
            value={form.name}
            maxLength={80}
            onChange={(event) => onChange({ ...form, name: event.target.value })}
          />
        </Field>
        <Field
          id="schedule-recipients"
          label="Send to"
          required
          hint={`E-mail addresses, one per line or separated by commas (${count} of ${MAX_RECIPIENTS}).`}
          error={shown("recipients")}
        >
          <Textarea
            id="schedule-recipients"
            rows={4}
            value={form.recipients}
            onChange={(event) => onChange({ ...form, recipients: event.target.value })}
          />
        </Field>
      </FormSection>
      <FormSection
        title="When"
        description="Emails go at 07:15 and cover whole days before the day they are sent."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="schedule-period" label="Covers" required>
            <SelectControl
              id="schedule-period"
              value={form.period}
              onChange={(next) =>
                onChange({
                  ...form,
                  period: ANALYTICS_PERIODS.find((period) => period === next) ?? form.period,
                })
              }
              placeholder="Choose the days"
              options={ANALYTICS_PERIODS.map((period) => ({
                value: period,
                label: ANALYTICS_PERIOD_LABELS[period],
              }))}
            />
          </Field>
          <Field id="schedule-frequency" label="How often" required>
            <SelectControl
              id="schedule-frequency"
              value={form.frequency}
              onChange={(next) =>
                onChange({
                  ...form,
                  frequency:
                    ANALYTICS_FREQUENCIES.find((frequency) => frequency === next) ?? form.frequency,
                })
              }
              placeholder="Choose how often"
              options={ANALYTICS_FREQUENCIES.map((frequency) => ({
                value: frequency,
                label: FREQUENCY_LABELS[frequency],
              }))}
            />
          </Field>
          {form.frequency === "weekly" ? (
            <Field id="schedule-weekday" label="Day of the week" required error={shown("weekday")}>
              <SelectControl
                id="schedule-weekday"
                value={form.weekday}
                onChange={(weekday) => onChange({ ...form, weekday })}
                placeholder="Choose a day"
                options={WEEKDAY_NAMES.map((name, index) => ({
                  value: String(index),
                  label: name,
                }))}
              />
            </Field>
          ) : null}
          {form.frequency === "monthly" ? (
            <Field
              id="schedule-month-day"
              label="Day of the month"
              required
              hint={`1 to ${LAST_MONTH_DAY}, so every month has it.`}
              error={shown("monthDay")}
            >
              <SelectControl
                id="schedule-month-day"
                value={form.monthDay}
                onChange={(monthDay) => onChange({ ...form, monthDay })}
                placeholder="Choose a day"
                options={Array.from({ length: LAST_MONTH_DAY }, (_, index) => ({
                  value: String(index + 1),
                  label: String(index + 1),
                }))}
              />
            </Field>
          ) : null}
        </div>
        {preview && form.isActive ? (
          <p className="text-sm text-muted-foreground" role="status">
            First email {formatDate(preview.runOn)}, covering {formatDate(preview.from)}
            {preview.from === preview.to ? "" : ` to ${formatDate(preview.to)}`}.
          </p>
        ) : null}
        <SwitchRow
          id="schedule-active"
          label="Active"
          description="Off keeps the email but sends nothing."
          checked={form.isActive}
          onCheckedChange={(isActive) => onChange({ ...form, isActive })}
        />
      </FormSection>
    </>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Not saved. Try again.";
}

/** A new scheduled email for the question the workspace link carries. */
export function ScheduleNew() {
  const router = useRouter();
  const search = useSearchParams();
  const { can } = useSession();
  const today = businessDateOf(new Date());
  const params: WorkspaceParams = Object.fromEntries(search.entries());
  const workspace = parseWorkspace(params, today, can("report.profit"));
  const query = savedQueryOf(workspace);
  const [id] = useState(() => uuidv7());
  const [form, setForm] = useState(() => emptySchedule());
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { create } = useScheduleMutation();
  const problems = scheduleProblems(form);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setError(null);
    create.mutate(scheduleBody(id, form, query), {
      onSuccess: (saved) => {
        toast.success(`“${saved.name}” is scheduled`);
        router.push(`${SCHEDULES}/${saved.id}`);
      },
      onError: (caught) => setError(errorText(caught)),
    });
  };
  const back = `/analytics?${new URLSearchParams(Object.entries(workspaceParams(workspace))).toString()}`;
  return (
    <>
      <PageHeader
        title="New scheduled email"
        breadcrumbs={[
          { label: "Analytics", href: back },
          { label: "Scheduled emails", href: SCHEDULES },
          { label: "New" },
        ]}
        description="The question below is sent as an Excel file; its days come from “Covers”."
      />
      <div className="flex flex-col gap-6">
        <Card className="max-w-240">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Question</CardTitle>
            <Button variant="outline" size="sm" asChild>
              <Link href={back}>Change it in the workspace</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <QuestionSummary query={query} />
          </CardContent>
        </Card>
        <FormLayout
          onSubmit={submit}
          dirty
          pending={create.isPending}
          submitLabel="Schedule the email"
          onCancel={() => router.push(back)}
          error={<FormError message={error} />}
        >
          <ScheduleFields form={form} onChange={setForm} problems={problems} showProblems={tried} />
        </FormLayout>
      </div>
    </>
  );
}

function sameForm(a: ScheduleForm, b: ScheduleForm): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function ScheduleSettings({ schedule }: { schedule: AnalyticsScheduleDto }) {
  const saved = scheduleForm(schedule);
  const [form, setForm] = useState(saved);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { update } = useScheduleMutation();
  const problems = scheduleProblems(form);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setError(null);
    update.mutate(
      { id: schedule.id, body: scheduleChanges(form) },
      {
        onSuccess: (next) => {
          setForm(scheduleForm(next));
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
      dirty={!sameForm(form, saved)}
      pending={update.isPending}
      submitLabel="Save changes"
      onCancel={sameForm(form, saved) ? undefined : () => setForm(saved)}
      error={<FormError message={error} />}
    >
      <ScheduleFields form={form} onChange={setForm} problems={problems} showProblems={tried} />
    </FormLayout>
  );
}

function RunsList({ id }: { id: string }) {
  const runs = useScheduleRuns(id);
  if (runs.isPending) return <PageSkeleton rows={4} />;
  if (runs.isError) return <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />;
  if (runs.data.length === 0)
    return (
      <EmptyState
        icon={MailCheck}
        title="No scheduled sends yet"
        description="Each scheduled send is listed here with its days, rows and any error. Sends started with “Send now” are in the activity."
      />
    );
  return (
    <ul className="flex max-w-240 flex-col gap-2" aria-label="Scheduled sends">
      {runs.data.map((run) => (
        <li key={run.id} className="flex flex-col gap-1 rounded-md border p-3 text-sm">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{formatDateTime(run.at)}</span>
            <Badge tone={RUN_TONES[run.status]}>{RUN_LABELS[run.status]}</Badge>
          </span>
          <span className="text-muted-foreground">
            {formatDate(run.from)}
            {run.from === run.to ? "" : ` to ${formatDate(run.to)}`} ·{" "}
            {run.rows.toLocaleString("en-US")} rows · {run.messageIds.length}{" "}
            {run.messageIds.length === 1 ? "recipient" : "recipients"}
          </span>
          {run.error ? (
            <span className="text-destructive-strong" role="note">
              {run.error}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** The workspace with the email's question for its period as of today. */
function workspaceHref(schedule: AnalyticsScheduleDto): string {
  const range = analyticsPeriodRange(schedule.period, businessDateOf(new Date()));
  const params = workspaceParams(workspaceFromSaved(schedule.query, range));
  return `/analytics?${new URLSearchParams({ schedule: schedule.id, ...params }).toString()}`;
}

/** One scheduled email: its settings, its question and what was sent. */
export function SchedulePage({ id }: { id: string }) {
  const router = useRouter();
  const schedule = useSchedule(id);
  const { update, remove, send } = useScheduleMutation();
  const [deleting, setDeleting] = useState(false);
  if (schedule.isPending) return <PageSkeleton rows={8} />;
  if (schedule.isError)
    return <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} />;
  const data = schedule.data;
  const sendNow = () =>
    send.mutate(data.id, {
      onSuccess: (result) => {
        if (result.failed === 0 && result.sent > 0) {
          toast.success(
            `Sent ${plural(result.rows, "row", "rows")} to ${plural(result.sent, "person", "people")}`,
          );
          return;
        }
        toast.error(
          result.sent === 0
            ? "Nothing was sent: check the e-mail settings and the addresses."
            : `${result.sent} sent, ${result.failed} failed: check the addresses.`,
        );
      },
      onError: (caught) => toast.error(errorText(caught)),
    });
  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Scheduled emails", href: SCHEDULES },
          { label: data.name },
        ]}
        status={<ActiveBadge active={data.isActive} />}
        facts={[
          { label: "When", value: timingText(data) },
          { label: "Covers", value: ANALYTICS_PERIOD_LABELS[data.period] },
          { label: "Next", value: data.isActive ? formatDate(data.nextRunOn) : "Off" },
          { label: "Owner", value: data.owner.name },
        ]}
        primaryAction={
          <Button onClick={sendNow} disabled={send.isPending} aria-busy={send.isPending}>
            <Send aria-hidden />
            {send.isPending ? "Sending…" : "Send now"}
          </Button>
        }
        actions={[
          {
            label: "Open in the workspace",
            icon: ExternalLink,
            onSelect: () => router.push(workspaceHref(data)),
          },
          {
            label: data.isActive ? "Turn off" : "Turn on",
            icon: Power,
            disabled: update.isPending,
            onSelect: () =>
              update.mutate(
                { id: data.id, body: { isActive: !data.isActive } },
                {
                  onSuccess: (next) => toast.success(next.isActive ? "Turned on" : "Turned off"),
                  onError: (caught) => toast.error(errorText(caught)),
                },
              ),
          },
          { label: "Delete", icon: Trash2, destructive: true, onSelect: () => setDeleting(true) },
        ]}
        tabs={[
          {
            value: "settings",
            label: "Settings",
            content: <ScheduleSettings key={data.updatedAt} schedule={data} />,
          },
          {
            value: "question",
            label: "Question",
            content: (
              <Card className="max-w-240">
                <CardContent className="flex flex-col gap-4 pt-6">
                  <QuestionSummary query={data.query} />
                  <div>
                    <Button variant="outline" asChild>
                      <Link href={workspaceHref(data)}>Change the question</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ),
          },
          { value: "sends", label: "Scheduled sends", content: <RunsList id={data.id} /> },
        ]}
        timeline={{ entityType: "analytics_schedule", entityId: data.id }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete “${data.name}”?`}
        description="No more emails are sent. Its past sends stay in the message log."
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(data.id, {
            onSuccess: () => {
              toast.success(`Deleted “${data.name}”`);
              router.push(SCHEDULES);
            },
            onError: (caught) => toast.error(errorText(caught)),
          })
        }
      />
    </>
  );
}
