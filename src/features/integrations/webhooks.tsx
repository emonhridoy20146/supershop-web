"use client";

import {
  uuidv7,
  WEBHOOK_DELIVERY_HEADER,
  WEBHOOK_DISABLE_AFTER,
  WEBHOOK_EVENT_HEADER,
  WEBHOOK_RETRY_MINUTES,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
  type WebhookDeliveryDto,
  type WebhookDto,
  type WebhookWithSecretDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Send, Webhook } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useSession } from "@/features/auth/session";
import { errorMessage, SecretDialog } from "@/features/settings/common";
import { CheckboxList, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { BranchChoice } from "./api-keys";
import {
  integrationKeys,
  useIntegrationMutation,
  useWebhook,
  useWebhookEvents,
  WEBHOOKS,
} from "./api";
import {
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_OPTIONS,
  DELIVERY_STATUS_TONES,
  deliveryResultText,
  EMPTY_WEBHOOK,
  eventGroups,
  eventsSummary,
  formFromWebhook,
  webhookBody,
  webhookPatch,
  webhookProblems,
  type WebhookForm,
} from "./webhook-model";

/**
 * INT-05 (D-183): outbound webhooks. Chosen events are POSTed to another system's address, signed
 * with the endpoint's secret, retried for a day, and the endpoint is switched off after repeated
 * failures. Each delivery can be inspected and sent again.
 */

function WebhookStatusBadge({
  webhook,
}: {
  webhook: Pick<WebhookDto, "isActive" | "disabledReason">;
}) {
  if (webhook.isActive) return <Badge tone="success">On</Badge>;
  if (webhook.disabledReason) return <Badge tone="destructive">Switched off</Badge>;
  return <Badge>Off</Badge>;
}

function DeliveryStatusBadge({ delivery }: { delivery: Pick<WebhookDeliveryDto, "status"> }) {
  return (
    <Badge tone={DELIVERY_STATUS_TONES[delivery.status]}>
      {DELIVERY_STATUS_LABELS[delivery.status]}
    </Badge>
  );
}

const lastDeliveryText = (webhook: Pick<WebhookDto, "lastDeliveryAt">) =>
  webhook.lastDeliveryAt ? formatDateTime(webhook.lastDeliveryAt) : "Nothing sent yet";

// List ------------------------------------------------------------------------------------------

const columns: ColumnDef<WebhookDto>[] = [
  {
    id: "name",
    header: "Name",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Name", sortField: "name", csv: (webhook) => webhook.name },
  },
  {
    id: "url",
    header: "Address",
    cell: ({ row }) => (
      <span className="line-clamp-1 font-mono text-xs break-all">{row.original.url}</span>
    ),
    meta: { label: "Address", csv: (webhook) => webhook.url },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <WebhookStatusBadge webhook={row.original} />,
    meta: { label: "Status", csv: (webhook) => (webhook.isActive ? "on" : "off") },
  },
  {
    id: "events",
    header: "Events",
    cell: ({ row }) => eventsSummary(row.original.events),
    meta: { label: "Events", lowPriority: true, csv: (webhook) => webhook.events.join(" ") },
  },
  {
    id: "lastDeliveryAt",
    header: "Last sent",
    cell: ({ row }) => lastDeliveryText(row.original),
    meta: { label: "Last sent", csv: (webhook) => webhook.lastDeliveryAt ?? "" },
  },
  {
    id: "pending",
    header: "Queued",
    cell: ({ row }) => <span className="tabular-nums">{row.original.pending}</span>,
    meta: { label: "Queued", align: "right", lowPriority: true, csv: (webhook) => webhook.pending },
  },
];

function AddButton() {
  return (
    <Button asChild>
      <Link href={`${WEBHOOKS}/new`}>
        <Plus aria-hidden />
        Add webhook
      </Link>
    </Button>
  );
}

const STATUS_OPTIONS = [
  { value: "all", label: "On and off" },
  { value: "active", label: "On" },
  { value: "inactive", label: "Off" },
];

export function WebhooksList() {
  const router = useRouter();
  const screen = useListScreen<WebhookDto>({
    screen: "settings.webhooks",
    path: "/webhook-endpoints",
    queryKey: (query) => [...integrationKeys.webhooks, "list", query],
    sort: "-createdAt",
    filters: { status: "all" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Send events (a sale, an order placed, a price change…) to another system as they happen, signed so it can trust them."
        primaryAction={<AddButton />}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(webhook) => webhook.id}
        onOpen={(webhook) => router.push(`${WEBHOOKS}/${webhook.id}`)}
        caption="Webhooks"
        exportName="webhooks"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name or address",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "all",
                options: STATUS_OPTIONS,
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(webhook) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{webhook.name}</span>
              <WebhookStatusBadge webhook={webhook} />
            </div>
            <span className="font-mono text-xs break-all">{webhook.url}</span>
            <span className="text-xs text-muted-foreground">
              {eventsSummary(webhook.events)} · {lastDeliveryText(webhook)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Webhook}
            title={screen.filtered ? "No webhooks match" : "No webhooks"}
            description={
              screen.filtered
                ? "Try another status or clear the filters."
                : "Add one when another system should hear about sales, orders or stock as they happen."
            }
            action={screen.filtered ? undefined : <AddButton />}
          />
        }
      />
    </>
  );
}

// Form ------------------------------------------------------------------------------------------

/** The events grouped by subject; one the person may not see cannot be ticked. */
function EventPicker({
  value,
  onChange,
  error,
}: {
  value: readonly string[];
  onChange: (events: string[]) => void;
  error: string | undefined;
}) {
  const { can } = useSession();
  const events = useWebhookEvents();
  if (events.isPending) return <Skeleton className="h-40 md:col-span-2" />;
  if (!events.data)
    return (
      <div className="md:col-span-2">
        <ErrorState error={events.error} onRetry={() => void events.refetch()} />
      </div>
    );
  const groups = eventGroups(events.data, (permission) => can(permission));
  return (
    <div className="flex flex-col gap-4 md:col-span-2">
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
      {groups.map((group) => {
        const keys = group.events.map((event) => event.key as string);
        return (
          <div key={group.label} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{group.label}</h3>
            <CheckboxList
              id={`hook-events-${group.label.toLowerCase().replaceAll(" ", "-")}`}
              legend={group.label}
              columns
              value={value.filter((event) => keys.includes(event))}
              onChange={(chosen) =>
                onChange([...value.filter((event) => !keys.includes(event)), ...chosen])
              }
              options={group.events.map((event) => ({
                value: event.key,
                label: event.label,
                description: event.allowed ? (
                  <span className="font-mono">{event.key}</span>
                ) : (
                  "You may not see these yourself"
                ),
                disabled: !event.allowed,
              }))}
            />
          </div>
        );
      })}
    </div>
  );
}

function WebhookFields({
  form,
  set,
  shown,
}: {
  form: WebhookForm;
  set: (patch: Partial<WebhookForm>) => void;
  shown: (key: string) => string | undefined;
}) {
  return (
    <>
      <FormSection title="Where to send">
        <Field id="hook-name" label="Name" required error={shown("name")}>
          <Input
            id="hook-name"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            aria-invalid={Boolean(shown("name"))}
            placeholder="e.g. ERP"
          />
        </Field>
        <Field
          id="hook-url"
          label="Address"
          required
          hint="The receiving system's https:// address. It must answer with a 2xx status within 10 seconds."
          error={shown("url")}
        >
          <Input
            id="hook-url"
            type="url"
            inputMode="url"
            value={form.url}
            onChange={(event) => set({ url: event.target.value })}
            aria-invalid={Boolean(shown("url"))}
            placeholder="https://"
          />
        </Field>
        <div className="md:col-span-2">
          <SwitchRow
            id="hook-active"
            label="Send events"
            description="Turn off to stop sending for a while; events are not queued while it is off."
            checked={form.isActive}
            onCheckedChange={(isActive) => set({ isActive })}
          />
        </div>
      </FormSection>
      <FormSection title="Events" description="Only what you may see yourself can be sent.">
        <EventPicker
          value={form.events}
          onChange={(events) => set({ events })}
          error={shown("events")}
        />
      </FormSection>
      <FormSection
        title="Branches"
        description="Events that belong to no branch, such as product changes, are always sent."
      >
        <BranchChoice
          id="hook-branches"
          allBranches={form.allBranches}
          branchIds={form.branchIds}
          onChange={(patch) =>
            set({
              ...(patch.allBranches === undefined ? {} : { allBranches: patch.allBranches }),
              ...(patch.branchIds ? { branchIds: patch.branchIds } : {}),
            })
          }
          error={shown("branchIds")}
          allLabel="Every branch I work in"
          allDescription="Turn off to send only some branches' events."
        />
      </FormSection>
    </>
  );
}

export function WebhookNew() {
  const router = useRouter();
  const mutation = useIntegrationMutation<WebhookWithSecretDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<WebhookForm>(EMPTY_WEBHOOK);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [created, setCreated] = useState<WebhookWithSecretDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = webhookProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<WebhookForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  return (
    <>
      <PageHeader
        title="Add webhook"
        breadcrumbs={[{ label: "Webhooks", href: WEBHOOKS }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (Object.keys(problems).length > 0) {
            setFormError("Check the fields marked in red.");
            return;
          }
          setFormError(null);
          mutation.mutate(
            { method: "post", path: "/webhook-endpoints", body: webhookBody(id, form) },
            {
              onSuccess: (webhook) => setCreated(webhook),
              onError: (error) => {
                setId(uuidv7());
                setFormError(errorMessage(error));
              },
            },
          );
        }}
        dirty={touched && !created}
        pending={mutation.isPending}
        submitLabel="Add webhook"
        onCancel={() => router.push(WEBHOOKS)}
        error={<FormError message={formError} />}
      >
        <WebhookFields form={form} set={set} shown={shown} />
      </FormLayout>
      <SecretDialog
        open={created !== null}
        onOpenChange={(open) => {
          if (!open && created) router.push(`${WEBHOOKS}/${created.id}`);
        }}
        title={`Webhook ${created?.name ?? ""} added`}
        description="The receiving system uses this secret to check that each event really comes from SuperShop."
        secret={created?.secret ?? null}
        what="signing secret"
        advice="You will not see this secret again. If it is lost, rotate it on the webhook's page and give the receiver the new one."
      />
    </>
  );
}

// Webhook page ----------------------------------------------------------------------------------

export function WebhookPage({ id }: { id: string }) {
  const query = useWebhook(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Webhook" breadcrumbs={[{ label: "Webhooks", href: WEBHOOKS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <WebhookDocument webhook={query.data} />;
}

function WebhookDocument({ webhook }: { webhook: WebhookDto }) {
  const mutation = useIntegrationMutation<WebhookDto>();
  const test = useIntegrationMutation<WebhookDeliveryDto>();
  const rotate = useIntegrationMutation<WebhookWithSecretDto>();
  const [rotating, setRotating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [tested, setTested] = useState<WebhookDeliveryDto | null>(null);
  const turn = (isActive: boolean) =>
    mutation.mutate(
      { method: "patch", path: `/webhook-endpoints/${webhook.id}`, body: { isActive } },
      {
        onSuccess: () =>
          toast.success(isActive ? `${webhook.name} is on` : `${webhook.name} is off`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <>
      <DocumentPage
        title={webhook.name}
        breadcrumbs={[{ label: "Webhooks", href: WEBHOOKS }, { label: webhook.name }]}
        status={<WebhookStatusBadge webhook={webhook} />}
        facts={[
          {
            label: "Address",
            value: <span className="font-mono text-xs break-all">{webhook.url}</span>,
          },
          { label: "Last sent", value: lastDeliveryText(webhook) },
          { label: "Queued", value: webhook.pending.toLocaleString("en-US") },
        ]}
        primaryAction={
          <Button
            variant="outline"
            disabled={test.isPending}
            onClick={() =>
              test.mutate(
                { method: "post", path: `/webhook-endpoints/${webhook.id}/test` },
                {
                  onSuccess: (delivery) => setTested(delivery),
                  onError: (error) => toast.error(errorMessage(error)),
                },
              )
            }
          >
            <Send aria-hidden />
            {test.isPending ? "Sending…" : "Send a test"}
          </Button>
        }
        actions={[
          webhook.isActive
            ? { label: "Turn off", onSelect: () => turn(false) }
            : { label: "Turn on", onSelect: () => turn(true) },
          { label: "Rotate signing secret", onSelect: () => setRotating(true) },
        ]}
        tabs={[
          {
            value: "deliveries",
            label: "Deliveries",
            content: <Deliveries webhook={webhook} />,
          },
          { value: "settings", label: "Settings", content: <EditWebhook webhook={webhook} /> },
          { value: "verify", label: "How to verify", content: <VerifyHelp /> },
        ]}
        timeline={{ entityType: "webhook", entityId: webhook.id }}
      />
      <ConfirmDialog
        open={rotating}
        onOpenChange={setRotating}
        title="Rotate the signing secret?"
        description="A new secret is made. Events are signed with both the old and the new secret for 24 hours, so you have time to update the receiver."
        confirmLabel="Rotate"
        pending={rotate.isPending}
        onConfirm={() =>
          rotate.mutate(
            { method: "post", path: `/webhook-endpoints/${webhook.id}/rotate-secret` },
            {
              onSuccess: (result) => {
                setRotating(false);
                setSecret(result.secret);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
      <SecretDialog
        open={secret !== null}
        onOpenChange={(open) => {
          if (!open) setSecret(null);
        }}
        title="New signing secret"
        description="The old secret keeps working for 24 hours."
        secret={secret}
        what="signing secret"
        advice="You will not see this secret again. Give it to the receiving system before the old one stops."
      />
      <Dialog open={tested !== null} onOpenChange={(open) => (open ? undefined : setTested(null))}>
        <DialogContent>
          {tested ? <DeliveryDetail webhook={webhook} delivery={tested} title="Test sent" /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SwitchedOffAlert({ webhook }: { webhook: WebhookDto }) {
  const mutation = useIntegrationMutation<WebhookDto>();
  if (webhook.isActive || !webhook.disabledReason) return null;
  return (
    <Alert tone="destructive" title="Switched off by the system">
      <p>{webhook.disabledReason}</p>
      <p className="mt-1">
        It happens after {WEBHOOK_DISABLE_AFTER} deliveries in a row give up. Fix the receiver, send
        a test, then turn it back on.
      </p>
      <Button
        className="mt-2"
        size="sm"
        disabled={mutation.isPending}
        onClick={() =>
          mutation.mutate(
            { method: "patch", path: `/webhook-endpoints/${webhook.id}`, body: { isActive: true } },
            {
              onSuccess: () => toast.success(`${webhook.name} is on`),
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      >
        Turn back on
      </Button>
    </Alert>
  );
}

// Deliveries ------------------------------------------------------------------------------------

const deliveryColumns: ColumnDef<WebhookDeliveryDto>[] = [
  {
    id: "createdAt",
    header: "Created",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "Created", sortField: "createdAt", csv: (delivery) => delivery.createdAt },
  },
  {
    id: "event",
    header: "Event",
    cell: ({ row }) => <span className="font-mono text-xs">{row.original.event}</span>,
    meta: { label: "Event", csv: (delivery) => delivery.event },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <DeliveryStatusBadge delivery={row.original} />,
    meta: { label: "Status", csv: (delivery) => DELIVERY_STATUS_LABELS[delivery.status] },
  },
  {
    id: "result",
    header: "Last attempt",
    cell: ({ row }) => deliveryResultText(row.original),
    meta: { label: "Last attempt", csv: deliveryResultText },
  },
  {
    id: "attempts",
    header: "Attempts",
    cell: ({ row }) => <span className="tabular-nums">{row.original.attempts}</span>,
    meta: {
      label: "Attempts",
      align: "right",
      lowPriority: true,
      csv: (delivery) => delivery.attempts,
    },
  },
];

function Deliveries({ webhook }: { webhook: WebhookDto }) {
  const events = useWebhookEvents();
  const [open, setOpen] = useState<WebhookDeliveryDto | null>(null);
  const screen = useListScreen<WebhookDeliveryDto>({
    screen: "settings.webhook-deliveries",
    path: `/webhook-endpoints/${webhook.id}/deliveries`,
    queryKey: (query) => [...integrationKeys.deliveries(webhook.id), query],
    sort: "-createdAt",
    filters: { status: "", event: "" },
  });
  const { state, update } = screen;
  return (
    <div className="flex flex-col gap-4">
      <SwitchedOffAlert webhook={webhook} />
      <DataTable
        {...screen.tableProps}
        columns={deliveryColumns}
        getRowId={(delivery) => delivery.id}
        onOpen={setOpen}
        caption="Deliveries"
        exportName={`webhook-${webhook.name}-deliveries`}
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [{ value: "", label: "Any status" }, ...DELIVERY_STATUS_OPTIONS],
                onChange: (status) => update({ status }),
              },
              {
                key: "event",
                label: "Event",
                value: state.filters.event ?? "",
                options: [
                  { value: "", label: "Any event" },
                  ...(events.data ?? [])
                    .filter((event) => webhook.events.includes(event.key))
                    .map((event) => ({ value: event.key, label: event.label })),
                ],
                onChange: (event) => update({ event }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(delivery) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono text-xs">{delivery.event}</span>
              <DeliveryStatusBadge delivery={delivery} />
            </div>
            <span className="text-sm">{deliveryResultText(delivery)}</span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(delivery.createdAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Send}
            title={screen.filtered ? "No deliveries match" : "Nothing sent yet"}
            description={
              screen.filtered
                ? "Try another status or event."
                : "Events show here as they are sent. Send a test to check the receiver."
            }
          />
        }
      />
      <Dialog open={open !== null} onOpenChange={(next) => (next ? undefined : setOpen(null))}>
        <DialogContent className="sm:max-w-2xl">
          {open ? (
            <DeliveryDetail
              webhook={webhook}
              delivery={open}
              title={`Delivery of ${open.event}`}
              onRedelivered={() => setOpen(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const JSON_INDENT = 2;

function DeliveryDetail({
  webhook,
  delivery,
  title,
  onRedelivered,
}: {
  webhook: WebhookDto;
  delivery: WebhookDeliveryDto;
  title: string;
  onRedelivered?: () => void;
}) {
  const mutation = useIntegrationMutation<WebhookDeliveryDto>();
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {formatDateTime(delivery.createdAt)} · {delivery.attempts}{" "}
          {delivery.attempts === 1 ? "attempt" : "attempts"}
        </DialogDescription>
      </DialogHeader>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Status</dt>
          <dd>
            <DeliveryStatusBadge delivery={delivery} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Last attempt</dt>
          <dd>{deliveryResultText(delivery)}</dd>
        </div>
        {delivery.deliveredAt ? (
          <div>
            <dt className="text-muted-foreground">Delivered</dt>
            <dd>{formatDateTime(delivery.deliveredAt)}</dd>
          </div>
        ) : null}
        {delivery.nextAttemptAt && delivery.status !== "delivered" ? (
          <div>
            <dt className="text-muted-foreground">Next try</dt>
            <dd>{formatDateTime(delivery.nextAttemptAt)}</dd>
          </div>
        ) : null}
        {delivery.lastError && delivery.lastStatusCode !== null ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Error</dt>
            <dd className="break-words">{delivery.lastError}</dd>
          </div>
        ) : null}
      </dl>
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">Body sent</span>
        <pre
          className="max-h-72 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs"
          aria-label="Body sent"
        >
          {JSON.stringify(delivery.payload, null, JSON_INDENT)}
        </pre>
      </div>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      {delivery.status === "pending" ? null : (
        <DialogFooter>
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() =>
              mutation.mutate(
                {
                  method: "post",
                  path: `/webhook-endpoints/${webhook.id}/deliveries/${delivery.id}/redeliver`,
                },
                {
                  onSuccess: () => {
                    toast.success("Queued to send again");
                    onRedelivered?.();
                  },
                },
              )
            }
          >
            Send again
          </Button>
        </DialogFooter>
      )}
    </>
  );
}

// Settings --------------------------------------------------------------------------------------

function EditWebhook({ webhook }: { webhook: WebhookDto }) {
  // Re-key on save so the form starts from what was stored.
  return <EditWebhookForm key={webhook.updatedAt} webhook={webhook} />;
}

function EditWebhookForm({ webhook }: { webhook: WebhookDto }) {
  const mutation = useIntegrationMutation<WebhookDto>();
  const [form, setForm] = useState<WebhookForm>(() => formFromWebhook(webhook));
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = webhookProblems(form);
  const patch = webhookPatch(webhook, form);
  const changed = Object.keys(patch).length > 0;
  const shown = (key: string) => (tried ? problems[key] : undefined);
  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) {
          setFormError("Check the fields marked in red.");
          return;
        }
        setFormError(null);
        mutation.mutate(
          { method: "patch", path: `/webhook-endpoints/${webhook.id}`, body: patch },
          {
            onSuccess: () => toast.success(`${webhook.name} saved`),
            onError: (error) => setFormError(errorMessage(error)),
          },
        );
      }}
      dirty={changed}
      pending={mutation.isPending}
      submitLabel="Save changes"
      error={<FormError message={formError} />}
    >
      <WebhookFields
        form={form}
        set={(next) => setForm((current) => ({ ...current, ...next }))}
        shown={shown}
      />
    </FormLayout>
  );
}

// Help ------------------------------------------------------------------------------------------

const VERIFY_SAMPLE = `// Node.js: check a SuperShop webhook before trusting it
import { createHmac, timingSafeEqual } from "node:crypto";

function isFromSuperShop(rawBody, headers, secret) {
  const timestamp = headers["${WEBHOOK_TIMESTAMP_HEADER}"];
  const signatures = headers["${WEBHOOK_SIGNATURE_HEADER}"].split(",");
  // Refuse anything older than 5 minutes (replays).
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = "v1=" + createHmac("sha256", secret)
    .update(timestamp + "." + rawBody).digest("hex");
  return signatures.some((signature) =>
    signature.trim().length === expected.length &&
    timingSafeEqual(Buffer.from(signature.trim()), Buffer.from(expected)));
}`;

function VerifyHelp() {
  const retries = WEBHOOK_RETRY_MINUTES.length;
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>What the receiver gets</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>
            Each event is a POST with a JSON body: <span className="font-mono">id</span>,{" "}
            <span className="font-mono">event</span>, <span className="font-mono">occurredAt</span>,{" "}
            <span className="font-mono">branchId</span>, <span className="font-mono">entity</span>{" "}
            and <span className="font-mono">data</span>. The headers say what it is:
          </p>
          <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-4">
            <dt className="font-mono text-xs">{WEBHOOK_EVENT_HEADER}</dt>
            <dd>The event, e.g. sale.completed.</dd>
            <dt className="font-mono text-xs">{WEBHOOK_DELIVERY_HEADER}</dt>
            <dd>The delivery id. The same event can arrive twice: ignore an id you have seen.</dd>
            <dt className="font-mono text-xs">{WEBHOOK_TIMESTAMP_HEADER}</dt>
            <dd>When it was signed, in seconds since 1970 (UTC).</dd>
            <dt className="font-mono text-xs">{WEBHOOK_SIGNATURE_HEADER}</dt>
            <dd>
              <span className="font-mono">v1=</span> and the hex HMAC-SHA256 of the timestamp, a dot
              and the raw body, keyed with the signing secret. For 24 hours after a rotation there
              are two, separated by a comma; accept either.
            </dd>
          </dl>
          <p>
            Answer with any 2xx status within 10 seconds. Anything else is tried again {retries}{" "}
            times over about a day, then given up; after {WEBHOOK_DISABLE_AFTER} give-ups in a row
            the webhook is switched off and you get a notification.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Checking the signature</CardTitle>
        </CardHeader>
        <CardContent>
          <pre
            className="overflow-x-auto rounded-md border bg-muted/40 p-3 font-mono text-xs"
            aria-label="Signature check example"
          >
            {VERIFY_SAMPLE}
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}
