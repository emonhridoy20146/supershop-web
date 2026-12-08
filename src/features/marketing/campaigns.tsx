"use client";

import {
  CAMPAIGN_STATUS_LABELS,
  CAMPAIGN_STATUSES,
  MESSAGE_CHANNEL_LABELS,
  MESSAGE_CHANNELS,
  uuidv7,
  type CampaignAction,
  type CampaignDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Megaphone, Pause, Pencil, Play, Plus, Rocket } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { marketingKeys, useActiveSegments, useMarketingMutation } from "./api";
import { MessageFields } from "./composer";
import {
  CAMPAIGN_ACTION_LABELS,
  CAMPAIGN_STATUS_TONES,
  campaignActions,
  campaignBody,
  campaignFormOf,
  campaignProblems,
  emptyCampaignForm,
  previewOf,
  progressText,
  type CampaignForm,
  type CampaignProblems,
  type MessageForm,
} from "./model";
import { Recipients, StatsTiles } from "./results";

const crumbs = [
  { label: "Marketing", href: "/marketing" },
  { label: "Campaigns", href: "/marketing/campaigns" },
];
const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);

const ACTION_ICONS = { launch: Rocket, pause: Pause, resume: Play, cancel: Ban } as const;

function CampaignStatus({ campaign }: { campaign: Pick<CampaignDto, "status"> }) {
  return (
    <Badge tone={CAMPAIGN_STATUS_TONES[campaign.status]}>
      {CAMPAIGN_STATUS_LABELS[campaign.status]}
    </Badge>
  );
}

const whenText = (campaign: CampaignDto) =>
  campaign.launchedAt
    ? formatDateTime(campaign.launchedAt)
    : campaign.scheduledAt
      ? `Planned ${formatDateTime(campaign.scheduledAt)}`
      : "Not launched";

function useCampaign(id: string) {
  return useQuery({
    queryKey: marketingKeys.item("campaigns", id),
    queryFn: () => api.get<CampaignDto>(`/campaigns/${id}`),
  });
}

/** MKT-03: every campaign, with how far it got. */
export function CampaignsList() {
  const { can } = useSession();
  const router = useRouter();
  const screen = useListScreen<CampaignDto>({
    screen: "marketing.campaigns",
    path: "/campaigns",
    queryKey: (query) => marketingKeys.list("campaigns", query),
    sort: "-createdAt",
    filters: { status: "", channel: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<CampaignDto>[] = [
    {
      id: "name",
      header: "Campaign",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <Link
            href={`/marketing/campaigns/${row.original.id}`}
            className="font-medium hover:underline"
          >
            {row.original.name}
          </Link>
          <span className="text-sm text-muted-foreground">{row.original.segment.name}</span>
        </span>
      ),
      meta: { label: "Campaign", sortField: "name", csv: (entry) => entry.name },
    },
    {
      id: "channel",
      header: "Channel",
      cell: ({ row }) => MESSAGE_CHANNEL_LABELS[row.original.channel],
      meta: { label: "Channel", csv: (entry) => MESSAGE_CHANNEL_LABELS[entry.channel] },
    },
    {
      id: "progress",
      header: "Progress",
      cell: ({ row }) => progressText(row.original.stats),
      meta: { label: "Progress", csv: (entry) => progressText(entry.stats) },
    },
    {
      id: "when",
      header: "When",
      cell: ({ row }) => whenText(row.original),
      meta: {
        label: "When",
        sortField: "scheduledAt",
        lowPriority: true,
        csv: (entry) => entry.launchedAt ?? entry.scheduledAt ?? "",
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <CampaignStatus campaign={row.original} />,
      meta: { label: "Status", csv: (entry) => CAMPAIGN_STATUS_LABELS[entry.status] },
    },
  ];
  return (
    <>
      <PageHeader
        title="Campaigns"
        description="One-off messages to a segment by SMS, e-mail, WhatsApp or app, with personal coupons and results."
        primaryAction={
          can("campaign.manage") ? (
            <Button asChild>
              <Link href="/marketing/campaigns/new">
                <Plus aria-hidden />
                New campaign
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Campaigns"
        exportName="campaigns"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search campaigns",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...CAMPAIGN_STATUSES.map((status) => ({
                    value: status,
                    label: CAMPAIGN_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
              {
                key: "channel",
                label: "Channel",
                value: state.filters.channel || ANY,
                options: [
                  { value: ANY, label: "Any channel" },
                  ...MESSAGE_CHANNELS.map((channel) => ({
                    value: channel,
                    label: MESSAGE_CHANNEL_LABELS[channel],
                  })),
                ],
                onChange: (value) => update({ channel: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(entry) => router.push(`/marketing/campaigns/${entry.id}`)}
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{entry.name}</span>
              <CampaignStatus campaign={entry} />
            </div>
            <span className="text-sm text-muted-foreground">
              {entry.segment.name} · {MESSAGE_CHANNEL_LABELS[entry.channel]}
            </span>
            <span className="text-sm">{progressText(entry.stats)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Megaphone}
            title={screen.filtered ? "No campaigns match" : "No campaigns yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Write to a segment — say, a weekend offer to customers who have not visited for 60 days."
            }
          />
        }
      />
    </>
  );
}

function CampaignFormScreen({ campaign }: { campaign?: CampaignDto }) {
  const router = useRouter();
  const segments = useActiveSegments();
  const mutation = useMarketingMutation<CampaignDto>();
  const [newId] = useState(uuidv7);
  const [initial] = useState<CampaignForm>(() =>
    campaign ? campaignFormOf(campaign) : emptyCampaignForm(),
  );
  const [form, setForm] = useState<CampaignForm>(initial);
  const [problems, setProblems] = useState<CampaignProblems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<CampaignForm>) => setForm((current) => ({ ...current, ...patch }));
  const segmentOptions = (segments.data ?? []).map((segment) => ({
    value: segment.id,
    label: `${segment.name} · ${segment.members.toLocaleString("en-US")} customers`,
  }));
  // A segment made inactive since the draft was saved still shows by name.
  if (campaign && !segmentOptions.some((option) => option.value === campaign.segment.id))
    segmentOptions.push({ value: campaign.segment.id, label: campaign.segment.name });
  return (
    <>
      <PageHeader
        title={campaign ? `Edit ${campaign.name}` : "New campaign"}
        breadcrumbs={[...crumbs, { label: campaign ? campaign.name : "New" }]}
      />
      <FormLayout
        dirty={JSON.stringify(form) !== JSON.stringify(initial)}
        pending={mutation.isPending}
        submitLabel={campaign ? "Save draft" : "Save as draft"}
        onCancel={() =>
          router.push(campaign ? `/marketing/campaigns/${campaign.id}` : "/marketing/campaigns")
        }
        error={<FormError message={formError} />}
        stickyActions
        onSubmit={(event) => {
          event.preventDefault();
          const found = campaignProblems(form, campaign?.id ?? newId);
          setProblems(found);
          if (Object.keys(found).length > 0) return setFormError("Check the highlighted fields");
          setFormError(null);
          mutation.mutate(
            campaign
              ? { method: "patch", path: `/campaigns/${campaign.id}`, body: campaignBody(form) }
              : { path: "/campaigns", body: { id: newId, ...campaignBody(form) } },
            {
              onSuccess: (saved) => {
                toast.success(`${saved.name} saved as a draft`);
                router.push(`/marketing/campaigns/${saved.id}`);
              },
              onError: (failure) => {
                setProblems(fieldErrorsOf(failure));
                setFormError(errorMessage(failure));
              },
            },
          );
        }}
      >
        <FormSection
          title="Campaign"
          description="Saved as a draft. You launch it from its page; nothing is sent before that."
        >
          <Field id="cmp-name" label="Name" required error={problems.name}>
            <Input
              {...describedBy("cmp-name", problems.name)}
              value={form.name}
              maxLength={80}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field
            id="cmp-segment"
            label="Send to"
            required
            hint="Who is in the segment is fixed when you launch."
            error={problems.segmentId}
          >
            <SelectControl
              id="cmp-segment"
              value={form.segmentId}
              onChange={(segmentId) => set({ segmentId })}
              options={segmentOptions}
              placeholder={
                segments.isPending
                  ? "Loading segments…"
                  : segmentOptions.length === 0
                    ? "No active segment"
                    : "Choose a segment"
              }
              invalid={Boolean(problems.segmentId)}
            />
          </Field>
          <Field
            id="cmp-when"
            label="Send at"
            hint="Dhaka time. Blank: as soon as it is launched. Messages wait for the promotional send window (Settings › Operating rules) and go to each customer at most once a day."
            error={problems.scheduledAt}
          >
            <Input
              {...describedBy("cmp-when", problems.scheduledAt)}
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(event) => set({ scheduledAt: event.target.value })}
            />
          </Field>
          <Field
            id="cmp-pace"
            label="Messages a minute"
            hint="Blank: the shop's default pace (Settings › Operating rules)."
            error={problems.throttlePerMinute}
          >
            <Input
              {...describedBy("cmp-pace", problems.throttlePerMinute)}
              type="number"
              min={1}
              max={1000}
              value={form.throttlePerMinute}
              onChange={(event) => set({ throttlePerMinute: event.target.value })}
            />
          </Field>
        </FormSection>
        <FormSection
          title="Message"
          description="Customers without marketing consent on the channel are skipped (CUS-07); every marketing message carries an opt-out link."
        >
          <MessageFields
            prefix="cmp"
            form={form}
            set={(patch: Partial<MessageForm>) => set(patch)}
            problems={problems}
          />
        </FormSection>
      </FormLayout>
    </>
  );
}

/** MKT-03: a new campaign, or a draft to edit. */
export function CampaignEditor({ id }: { id?: string }) {
  if (!id) return <CampaignFormScreen />;
  return <LoadedEditor id={id} />;
}

function LoadedEditor({ id }: { id: string }) {
  const campaign = useCampaign(id);
  if (campaign.isPending) return <PageSkeleton />;
  if (campaign.isError)
    return <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />;
  if (campaign.data.status !== "draft")
    return (
      <>
        <PageHeader
          title={`Edit ${campaign.data.name}`}
          breadcrumbs={[...crumbs, { label: campaign.data.name }]}
        />
        <Alert tone="warning" title="Only drafts can be changed">
          This campaign is {CAMPAIGN_STATUS_LABELS[campaign.data.status].toLowerCase()}.{" "}
          <Link href={`/marketing/campaigns/${id}`} className="underline">
            Back to the campaign
          </Link>
        </Alert>
      </>
    );
  return <CampaignFormScreen key={campaign.data.id} campaign={campaign.data} />;
}

function MessageTab({ campaign }: { campaign: CampaignDto }) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">Send by</dt>
          <dd className="text-sm">
            {MESSAGE_CHANNEL_LABELS[campaign.channel]}
            {campaign.fallbackToSms ? ", SMS when that fails" : ""}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted-foreground">Personal coupon</dt>
          <dd className="text-sm">
            {campaign.promotion
              ? `${campaign.promotion.name} · valid ${campaign.couponValidDays} days`
              : "None"}
          </dd>
        </div>
        {campaign.subject ? (
          <div className="flex flex-col gap-0.5 sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Subject</dt>
            <dd className="text-sm">{campaign.subject}</dd>
          </div>
        ) : null}
      </dl>
      <section className="flex flex-col gap-1 rounded-md border p-3" aria-labelledby="cmp-text">
        <h3 id="cmp-text" className="text-xs font-medium text-muted-foreground">
          Text
        </h3>
        <p className="font-mono text-sm whitespace-pre-line break-words">{campaign.text}</p>
      </section>
      <section
        className="flex flex-col gap-1 rounded-md border bg-muted/40 p-3"
        aria-labelledby="cmp-sample"
      >
        <h3 id="cmp-sample" className="text-xs font-medium text-muted-foreground">
          What a customer reads (sample values)
        </h3>
        <p className="text-sm whitespace-pre-line break-words">{previewOf(campaign.text)}</p>
      </section>
    </div>
  );
}

/** NTF-06 (D-212): what holds a launched campaign's messages back. */
const SEND_RULES =
  " Outside the promotional send window they wait until it opens; a customer gets at most one promotion a day, and numbers on the do-not-call list get none.";

const CONFIRM_TEXT: Readonly<Record<CampaignAction, (campaign: CampaignDto) => string>> = {
  launch: (campaign) =>
    (campaign.scheduledAt
      ? `The members of ${campaign.segment.name} are fixed now and the messages go out at ${formatDateTime(campaign.scheduledAt)}.`
      : `The members of ${campaign.segment.name} are fixed now and the messages start going out at once.`) +
    SEND_RULES,
  pause: () => "No more messages go out until you resume it.",
  resume: () => "The waiting messages start going out again.",
  cancel: () => "Messages not yet sent are dropped. This cannot be undone.",
};

/** MKT-03, MKT-09: one campaign — its results, its message and who got it. */
export function CampaignPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const campaign = useCampaign(id);
  const act = useMarketingMutation<CampaignDto>();
  const [asking, setAsking] = useState<CampaignAction | null>(null);
  if (campaign.isPending) return <PageSkeleton />;
  if (campaign.isError)
    return <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />;
  const data = campaign.data;
  const actions = can("campaign.send") ? campaignActions(data.status) : [];
  const run = (action: CampaignAction) =>
    act.mutate(
      { path: `/campaigns/${data.id}/actions`, body: { action } },
      {
        onSuccess: (saved) => {
          toast.success(`${saved.name}: ${CAMPAIGN_STATUS_LABELS[saved.status].toLowerCase()}`);
          setAsking(null);
        },
        onError: (failure) => {
          toast.error(errorMessage(failure));
          setAsking(null);
        },
      },
    );
  const launch = actions.includes("launch");
  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.name }]}
        status={<CampaignStatus campaign={data} />}
        facts={[
          {
            label: "Segment",
            value: can("segment.view") ? (
              <Link href={`/customers/segments/${data.segment.id}`} className="hover:underline">
                {data.segment.name}
              </Link>
            ) : (
              data.segment.name
            ),
          },
          { label: "Channel", value: MESSAGE_CHANNEL_LABELS[data.channel] },
          {
            label: "Send at",
            value: data.scheduledAt ? formatDateTime(data.scheduledAt) : "When launched",
          },
          ...(data.launchedAt
            ? [
                {
                  label: "Launched",
                  value: `${formatDateTime(data.launchedAt)}${data.launchedBy ? ` by ${data.launchedBy.name}` : ""}`,
                },
              ]
            : []),
          ...(data.completedAt
            ? [{ label: "Finished", value: formatDateTime(data.completedAt) }]
            : []),
        ]}
        primaryAction={
          launch ? (
            <Button onClick={() => setAsking("launch")} disabled={act.isPending}>
              <Rocket aria-hidden />
              Launch
            </Button>
          ) : undefined
        }
        actions={[
          ...(data.status === "draft" && can("campaign.manage")
            ? [
                {
                  label: "Edit draft",
                  icon: Pencil,
                  onSelect: () => router.push(`/marketing/campaigns/${data.id}/edit`),
                },
              ]
            : []),
          ...actions
            .filter((action) => action !== "launch")
            .map((action) => ({
              label: CAMPAIGN_ACTION_LABELS[action],
              icon: ACTION_ICONS[action],
              destructive: action === "cancel",
              disabled: act.isPending,
              onSelect: () =>
                action === "pause" || action === "resume" ? run(action) : setAsking(action),
            })),
        ]}
        tabs={[
          {
            value: "results",
            label: "Results",
            content: (
              <div className="flex flex-col gap-6">
                <StatsTiles stats={data.stats} label="Results" />
                <Recipients
                  kind="campaign"
                  id={data.id}
                  path={`/campaigns/${data.id}/messages`}
                  sort="createdAt"
                  emptyText={
                    data.status === "draft" || data.status === "scheduled"
                      ? "Recipients are listed once the campaign starts sending."
                      : "Nobody in the segment could be written to."
                  }
                />
              </div>
            ),
          },
          { value: "message", label: "Message", content: <MessageTab campaign={data} /> },
        ]}
        timeline={{ entityType: "campaign", entityId: data.id }}
      />
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => (open ? null : setAsking(null))}
        title={asking ? `${CAMPAIGN_ACTION_LABELS[asking]}?` : ""}
        description={asking ? CONFIRM_TEXT[asking](data) : undefined}
        confirmLabel={asking ? CAMPAIGN_ACTION_LABELS[asking] : ""}
        destructive={asking === "cancel"}
        pending={act.isPending}
        onConfirm={() => (asking ? run(asking) : undefined)}
      />
    </>
  );
}
