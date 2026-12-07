"use client";

import {
  AUTOMATION_TIMING,
  AUTOMATION_TRIGGER_LABELS,
  AUTOMATION_TRIGGERS,
  MESSAGE_CHANNEL_LABELS,
  uuidv7,
  type AutomationDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Power, PowerOff, Workflow } from "lucide-react";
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
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf, STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { marketingKeys, useActiveSegments, useMarketingMutation } from "./api";
import { MessageFields } from "./composer";
import {
  automationBody,
  automationFormOf,
  automationProblems,
  emptyAutomationForm,
  previewOf,
  timingText,
  type AutomationForm,
  type AutomationProblems,
  type MessageForm,
} from "./model";
import { Recipients, StatsTiles } from "./results";

const crumbs = [
  { label: "Marketing", href: "/marketing" },
  { label: "Automations", href: "/marketing/automations" },
];
const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const UNIT_LABELS = { days: "Days", hours: "Hours" } as const;

function useAutomation(id: string) {
  return useQuery({
    queryKey: marketingKeys.item("automations", id),
    queryFn: () => api.get<AutomationDto>(`/automations/${id}`),
  });
}

const sentText = (automation: AutomationDto) =>
  `${automation.stats.sent.toLocaleString("en-US")} sent in 30 days`;

/** MKT-04: messages that go out by themselves on an event. */
export function AutomationsList() {
  const { can } = useSession();
  const screen = useListScreen<AutomationDto>({
    screen: "marketing.automations",
    path: "/automations",
    queryKey: (query) => marketingKeys.list("automations", query),
    sort: "name",
    filters: { active: "all", trigger: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<AutomationDto>[] = [
    {
      id: "name",
      header: "Automation",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <Link
            href={`/marketing/automations/${row.original.id}`}
            className="font-medium hover:underline"
          >
            {row.original.name}
          </Link>
          <span className="text-sm text-muted-foreground">
            {timingText(row.original.trigger, row.original.delay)}
          </span>
        </span>
      ),
      meta: { label: "Automation", sortField: "name", csv: (entry) => entry.name },
    },
    {
      id: "channel",
      header: "Channel",
      cell: ({ row }) => MESSAGE_CHANNEL_LABELS[row.original.channel],
      meta: { label: "Channel", csv: (entry) => MESSAGE_CHANNEL_LABELS[entry.channel] },
    },
    {
      id: "segment",
      header: "Only for",
      cell: ({ row }) => row.original.segment?.name ?? "Every customer",
      meta: {
        label: "Only for",
        lowPriority: true,
        csv: (entry) => entry.segment?.name ?? "Every customer",
      },
    },
    {
      id: "sent",
      header: "Last 30 days",
      cell: ({ row }) => sentText(row.original),
      meta: { label: "Last 30 days", csv: (entry) => entry.stats.sent },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
      meta: { label: "Status", csv: (entry) => (entry.isActive ? "On" : "Off") },
    },
  ];
  return (
    <>
      <PageHeader
        title="Automations"
        description="Birthday wishes, welcomes, win-backs and reminders that go out by themselves, checked every hour."
        primaryAction={
          can("campaign.manage") ? (
            <Button asChild>
              <Link href="/marketing/automations/new">
                <Plus aria-hidden />
                New automation
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Automations"
        exportName="automations"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "trigger",
                label: "When",
                value: state.filters.trigger || ANY,
                options: [
                  { value: ANY, label: "Any event" },
                  ...AUTOMATION_TRIGGERS.map((trigger) => ({
                    value: trigger,
                    label: AUTOMATION_TRIGGER_LABELS[trigger],
                  })),
                ],
                onChange: (value) => update({ trigger: fromAny(value) }),
              },
              {
                key: "active",
                label: "Status",
                value: state.filters.active ?? "all",
                options: STATUS_FILTER_OPTIONS,
                onChange: (active) => update({ active }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/marketing/automations/${entry.id}`}
                className="font-medium hover:underline"
              >
                {entry.name}
              </Link>
              <StatusBadge status={entry.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {timingText(entry.trigger, entry.delay)} · {MESSAGE_CHANNEL_LABELS[entry.channel]}
            </span>
            <span className="text-sm">{sentText(entry)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Workflow}
            title={screen.filtered ? "No automations match" : "No automations yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Wish customers a happy birthday, welcome new ones, or win back those who stopped coming."
            }
          />
        }
      />
    </>
  );
}

function AutomationFormScreen({ automation }: { automation?: AutomationDto }) {
  const router = useRouter();
  const { can } = useSession();
  const segments = useActiveSegments();
  const mutation = useMarketingMutation<AutomationDto>();
  const [newId] = useState(uuidv7);
  const [initial] = useState<AutomationForm>(() =>
    automation ? automationFormOf(automation) : emptyAutomationForm(),
  );
  const [form, setForm] = useState<AutomationForm>(initial);
  const [problems, setProblems] = useState<AutomationProblems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<AutomationForm>) => setForm((current) => ({ ...current, ...patch }));
  const timing = AUTOMATION_TIMING[form.trigger];
  const segmentOptions = (segments.data ?? []).map((segment) => ({
    value: segment.id,
    label: `${segment.name} · ${segment.members.toLocaleString("en-US")} customers`,
  }));
  if (
    automation?.segment &&
    !segmentOptions.some((option) => option.value === automation.segment?.id)
  )
    segmentOptions.push({ value: automation.segment.id, label: automation.segment.name });
  // Switching one on sends messages, so it needs the right to send (the API checks it too).
  const canSwitch = can("campaign.send") || form.isActive;
  return (
    <>
      <PageHeader
        title={automation ? `Edit ${automation.name}` : "New automation"}
        breadcrumbs={[...crumbs, { label: automation ? automation.name : "New" }]}
      />
      <FormLayout
        dirty={JSON.stringify(form) !== JSON.stringify(initial)}
        pending={mutation.isPending}
        submitLabel={automation ? "Save automation" : "Create automation"}
        onCancel={() =>
          router.push(
            automation ? `/marketing/automations/${automation.id}` : "/marketing/automations",
          )
        }
        error={<FormError message={formError} />}
        stickyActions
        onSubmit={(event) => {
          event.preventDefault();
          const found = automationProblems(form, automation?.id ?? newId);
          setProblems(found);
          if (Object.keys(found).length > 0) return setFormError("Check the highlighted fields");
          setFormError(null);
          mutation.mutate(
            automation
              ? {
                  method: "patch",
                  path: `/automations/${automation.id}`,
                  body: automationBody(form),
                }
              : { path: "/automations", body: { id: newId, ...automationBody(form) } },
            {
              onSuccess: (saved) => {
                toast.success(`${saved.name} saved${saved.isActive ? " and on" : ""}`);
                router.push(`/marketing/automations/${saved.id}`);
              },
              onError: (failure) => {
                setProblems(fieldErrorsOf(failure));
                setFormError(errorMessage(failure));
              },
            },
          );
        }}
      >
        <FormSection title="When it sends">
          <Field id="aut-name" label="Name" required error={problems.name}>
            <Input
              {...describedBy("aut-name", problems.name)}
              value={form.name}
              maxLength={80}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field id="aut-trigger" label="Event" required hint={timing.hint}>
            <SelectControl
              id="aut-trigger"
              value={form.trigger}
              onChange={(value) =>
                set({
                  trigger: AUTOMATION_TRIGGERS.find((trigger) => trigger === value) ?? form.trigger,
                })
              }
              options={AUTOMATION_TRIGGERS.map((trigger) => ({
                value: trigger,
                label: AUTOMATION_TRIGGER_LABELS[trigger],
              }))}
              placeholder="Choose"
            />
          </Field>
          {timing.unit ? (
            <Field id="aut-delay" label={UNIT_LABELS[timing.unit]} required error={problems.delay}>
              <Input
                {...describedBy("aut-delay", problems.delay)}
                type="number"
                min={1}
                max={365}
                value={form.delay}
                onChange={(event) => set({ delay: event.target.value })}
              />
            </Field>
          ) : null}
          <Field
            id="aut-segment"
            label="Only for"
            hint="Leave as every customer, or narrow it to a segment."
            error={problems.segmentId}
          >
            <SelectControl
              id="aut-segment"
              value={form.segmentId}
              onChange={(segmentId) => set({ segmentId })}
              noneLabel="Every customer"
              options={segmentOptions}
              placeholder={segments.isPending ? "Loading segments…" : "Every customer"}
            />
          </Field>
          <div className="md:col-span-2">
            <SwitchRow
              id="aut-active"
              label="On"
              description={
                canSwitch
                  ? "When on, it is checked every hour; each customer gets it at most once per event."
                  : "Switching it on needs the right to send campaigns."
              }
              checked={form.isActive}
              disabled={!canSwitch}
              onCheckedChange={(isActive) => set({ isActive })}
            />
          </div>
        </FormSection>
        <FormSection
          title="Message"
          description="Customers without marketing consent on the channel are skipped (CUS-07)."
        >
          <MessageFields
            prefix="aut"
            form={form}
            set={(patch: Partial<MessageForm>) => set(patch)}
            problems={problems}
          />
        </FormSection>
      </FormLayout>
    </>
  );
}

/** MKT-04: a new automation, or one to edit. */
export function AutomationEditor({ id }: { id?: string }) {
  if (!id) return <AutomationFormScreen />;
  return <LoadedEditor id={id} />;
}

function LoadedEditor({ id }: { id: string }) {
  const automation = useAutomation(id);
  if (automation.isPending) return <PageSkeleton />;
  if (automation.isError)
    return <ErrorState error={automation.error} onRetry={() => void automation.refetch()} />;
  return <AutomationFormScreen key={automation.data.id} automation={automation.data} />;
}

function MessageTab({ automation }: { automation: AutomationDto }) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">Send by</dt>
          <dd className="text-sm">
            {MESSAGE_CHANNEL_LABELS[automation.channel]}
            {automation.fallbackToSms ? ", SMS when that fails" : ""}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">Personal coupon</dt>
          <dd className="text-sm">
            {automation.promotion
              ? `${automation.promotion.name} · valid ${automation.couponValidDays} days`
              : "None"}
          </dd>
        </div>
        {automation.subject ? (
          <div className="flex flex-col gap-0.5 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Subject</dt>
            <dd className="text-sm">{automation.subject}</dd>
          </div>
        ) : null}
      </dl>
      <section className="flex flex-col gap-1 rounded-md border p-3" aria-labelledby="aut-text">
        <h3 id="aut-text" className="text-xs font-medium text-muted-foreground">
          Text
        </h3>
        <p className="font-mono text-sm whitespace-pre-line break-words">{automation.text}</p>
      </section>
      <section
        className="flex flex-col gap-1 rounded-md border bg-muted/40 p-3"
        aria-labelledby="aut-sample"
      >
        <h3 id="aut-sample" className="text-xs font-medium text-muted-foreground">
          What a customer reads (sample values)
        </h3>
        <p className="text-sm whitespace-pre-line break-words">{previewOf(automation.text)}</p>
      </section>
    </div>
  );
}

/** MKT-04, MKT-09: one automation — its last 30 days, its message and who got it. */
export function AutomationPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const automation = useAutomation(id);
  const toggle = useMarketingMutation<AutomationDto>();
  if (automation.isPending) return <PageSkeleton />;
  if (automation.isError)
    return <ErrorState error={automation.error} onRetry={() => void automation.refetch()} />;
  const data = automation.data;
  const switchTo = (isActive: boolean) =>
    toggle.mutate(
      {
        method: "patch",
        path: `/automations/${data.id}`,
        body: automationBody({ ...automationFormOf(data), isActive }),
      },
      {
        onSuccess: (saved) => toast.success(`${saved.name} is ${saved.isActive ? "on" : "off"}`),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const canManage = can("campaign.manage");
  const canSwitchOn = canManage && can("campaign.send");
  return (
    <DocumentPage
      title={data.name}
      breadcrumbs={[...crumbs, { label: data.name }]}
      status={<StatusBadge status={data.isActive ? "active" : "inactive"} />}
      facts={[
        { label: "When", value: timingText(data.trigger, data.delay) },
        { label: "Channel", value: MESSAGE_CHANNEL_LABELS[data.channel] },
        {
          label: "Only for",
          value: data.segment ? (
            can("segment.view") ? (
              <Link href={`/customers/segments/${data.segment.id}`} className="hover:underline">
                {data.segment.name}
              </Link>
            ) : (
              data.segment.name
            )
          ) : (
            "Every customer"
          ),
        },
        { label: "Last run", value: data.lastRunAt ? formatDateTime(data.lastRunAt) : "Not yet" },
      ]}
      primaryAction={
        canManage ? (
          <Button onClick={() => router.push(`/marketing/automations/${data.id}/edit`)}>
            <Pencil aria-hidden />
            Edit
          </Button>
        ) : undefined
      }
      actions={[
        ...(data.isActive && canManage
          ? [
              {
                label: "Switch off",
                icon: PowerOff,
                disabled: toggle.isPending,
                onSelect: () => switchTo(false),
              },
            ]
          : []),
        ...(!data.isActive && canSwitchOn
          ? [
              {
                label: "Switch on",
                icon: Power,
                disabled: toggle.isPending,
                onSelect: () => switchTo(true),
              },
            ]
          : []),
      ]}
      tabs={[
        {
          value: "results",
          label: "Results",
          content: (
            <div className="flex flex-col gap-6">
              <StatsTiles stats={data.stats} label="Last 30 days" />
              <Recipients
                kind="automation"
                id={data.id}
                path={`/automations/${data.id}/messages`}
                sort="-createdAt"
                emptyText={
                  data.isActive
                    ? "Nobody has met the event yet. It is checked every hour."
                    : "Switch it on to start sending."
                }
              />
            </div>
          ),
        },
        { value: "message", label: "Message", content: <MessageTab automation={data} /> },
      ]}
      timeline={{ entityType: "automation", entityId: data.id }}
    />
  );
}
