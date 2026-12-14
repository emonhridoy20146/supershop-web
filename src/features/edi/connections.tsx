"use client";

import {
  EDI_FORMAT_LABELS,
  EDI_KEY_PREFIX,
  EDIFACT_CONTENT_TYPE,
  uuidv7,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
  type EdiConnectionCredentialsDto,
  type EdiConnectionDto,
  type SupplierDto,
  type SupplierListItemDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Cable, KeyRound, ListTree, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useSupplier } from "@/features/suppliers/api";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SecretDialog } from "@/features/settings/secret-dialog";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  ediKeys,
  useEdiConnection,
  useEdiMutation,
  useSupplierEdiConnection,
  useSupplierPortalUsers,
} from "./api";
import { EdiMessagesTable } from "./messages";
import {
  backlogText,
  backlogTone,
  connectionBody,
  connectionHref,
  connectionPatch,
  connectionProblems,
  EDI_MESSAGES_PATH,
  EDI_PATH,
  EMPTY_CONNECTION,
  FORMAT_OPTIONS,
  formFromConnection,
  modeText,
  newConnectionHref,
  type ConnectionForm,
} from "./model";

/**
 * SRM-12 (D-213): EDI with large suppliers, alongside the portal for small ones. One connection a
 * supplier: orders, cancellations and receipt advice go out; order responses, despatch advice and
 * invoices come in, each acting as one of the supplier's portal users.
 */

const CRUMB = { label: "Supplier EDI", href: EDI_PATH };

export function ConnectionStatusBadge({
  connection,
}: {
  connection: Pick<EdiConnectionDto, "isActive">;
}) {
  return connection.isActive ? (
    <Badge tone="success">On</Badge>
  ) : (
    <Badge tone="destructive">Switched off</Badge>
  );
}

function BacklogBadge({ connection }: { connection: Pick<EdiConnectionDto, "backlog"> }) {
  return <Badge tone={backlogTone(connection.backlog)}>{backlogText(connection.backlog)}</Badge>;
}

const lastText = (value: string | null, none: string) => (value ? formatDateTime(value) : none);

// List ------------------------------------------------------------------------------------------

const columns: ColumnDef<EdiConnectionDto>[] = [
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => <span className="font-medium">{row.original.supplier.name}</span>,
    meta: { label: "Supplier", sortField: "supplier", csv: (row) => row.supplier.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ConnectionStatusBadge connection={row.original} />,
    meta: { label: "Status", csv: (row) => (row.isActive ? "on" : "off") },
  },
  {
    id: "format",
    header: "Format",
    cell: ({ row }) => EDI_FORMAT_LABELS[row.original.format],
    meta: { label: "Format", lowPriority: true, csv: (row) => row.format },
  },
  {
    id: "partnerId",
    header: "Partner id",
    cell: ({ row }) => <span className="font-mono text-xs">{row.original.partnerId}</span>,
    meta: { label: "Partner id", lowPriority: true, csv: (row) => row.partnerId },
  },
  {
    id: "mode",
    header: "Orders",
    cell: ({ row }) => modeText(row.original),
    meta: { label: "Orders", csv: (row) => row.mode },
  },
  {
    id: "lastInboundAt",
    header: "Last received",
    cell: ({ row }) => lastText(row.original.lastInboundAt, "Nothing yet"),
    meta: { label: "Last received", lowPriority: true, csv: (row) => row.lastInboundAt ?? "" },
  },
  {
    id: "backlog",
    header: "Waiting to go",
    cell: ({ row }) => <BacklogBadge connection={row.original} />,
    meta: { label: "Waiting to go", csv: (row) => backlogText(row.backlog) },
  },
];

function AddButton({ supplierId }: { supplierId?: string }) {
  return (
    <Button asChild>
      <Link href={newConnectionHref(supplierId)}>
        <Plus aria-hidden />
        Connect a supplier
      </Link>
    </Button>
  );
}

const STATUS_OPTIONS = [
  { value: "all", label: "On and off" },
  { value: "active", label: "On" },
  { value: "inactive", label: "Switched off" },
];

export function EdiConnectionsList() {
  const router = useRouter();
  const { can } = useSession();
  const canManage = can("supplier.edi.manage");
  const screen = useListScreen<EdiConnectionDto>({
    screen: "purchasing.edi",
    path: "/edi/connections",
    queryKey: (query) => [...ediKeys.connections, "list", query],
    sort: "-createdAt",
    filters: { status: "all" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Supplier EDI"
        description="Exchange orders, despatch advice and invoices with large suppliers' systems. Small suppliers keep using the portal."
        primaryAction={canManage ? <AddButton /> : undefined}
        actions={[
          {
            label: "All EDI messages",
            icon: ListTree,
            onSelect: () => router.push(EDI_MESSAGES_PATH),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(connection) => connection.id}
        onOpen={(connection) => router.push(connectionHref(connection.id))}
        caption="EDI connections"
        exportName="edi-connections"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search supplier or partner id",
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
        renderCard={(connection) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{connection.supplier.name}</span>
              <ConnectionStatusBadge connection={connection} />
            </div>
            <span className="text-sm">
              {EDI_FORMAT_LABELS[connection.format]} · {modeText(connection)}
            </span>
            <span className="text-xs text-muted-foreground">{backlogText(connection.backlog)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Cable}
            title={screen.filtered ? "No connections match" : "No EDI connections"}
            description={
              screen.filtered
                ? "Try another status or clear the search."
                : "Connect a supplier whose system sends despatch advice and invoices by EDI."
            }
            action={screen.filtered || !canManage ? undefined : <AddButton />}
          />
        }
      />
    </>
  );
}

// Form ------------------------------------------------------------------------------------------

const SUPPLIER_PICKER_SIZE = 20;
const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: SUPPLIER_PICKER_SIZE, sort: "name" },
    })
  ).data;

/** The supplier's portal user the EDI key acts as: its permissions decide what EDI may do. */
function ActingUserField({
  supplierId,
  value,
  onChange,
  error,
}: {
  supplierId: string;
  value: string;
  onChange: (userId: string) => void;
  error: string | undefined;
}) {
  const users = useSupplierPortalUsers(supplierId);
  const active = (users.data ?? []).filter((user) => user.isActive || user.id === value);
  const hint = (): ReactNode => {
    if (!supplierId) return "Choose the supplier first.";
    if (users.isError) return `The portal users could not be read: ${errorMessage(users.error)}`;
    if (users.data && active.length === 0)
      return (
        <>
          This supplier has no active portal user.{" "}
          <Link href={`/suppliers/${supplierId}?tab=portal`} className="underline">
            Add one on the supplier&apos;s Portal tab
          </Link>
          .
        </>
      );
    return "What it may do (respond to orders, send despatch advice, send invoices) follows this user's portal permissions. Activity is recorded as this user, marked (EDI).";
  };
  return (
    <Field id="edi-user" label="Acts as portal user" required hint={hint()} error={error}>
      {users.isPending && supplierId ? (
        <Skeleton className="h-9" />
      ) : (
        <SelectControl
          id="edi-user"
          value={value}
          onChange={onChange}
          options={active.map((user) => ({
            value: user.id,
            label: user.isActive ? user.name : `${user.name} (switched off)`,
          }))}
          placeholder="Choose a portal user"
          disabled={!supplierId || active.length === 0}
          invalid={Boolean(error)}
        />
      )}
    </Field>
  );
}

function ConnectionFields({
  form,
  set,
  shown,
  supplierChoice,
  disabled = false,
}: {
  form: ConnectionForm;
  set: (patch: Partial<ConnectionForm>) => void;
  shown: (key: string) => string | undefined;
  supplierChoice?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-6">
      <FormSection title="Supplier">
        {supplierChoice}
        <ActingUserField
          supplierId={form.supplierId}
          value={form.actingUserId}
          onChange={(actingUserId) => set({ actingUserId })}
          error={shown("actingUserId")}
        />
      </FormSection>
      <FormSection
        title="Format and identifiers"
        description="As agreed with the supplier's EDI team."
      >
        <Field id="edi-format" label="Format" required>
          <SelectControl
            id="edi-format"
            value={form.format}
            onChange={(format) => set({ format: format === "json" ? "json" : "edifact" })}
            options={FORMAT_OPTIONS}
            placeholder="Choose a format"
          />
        </Field>
        <Field
          id="edi-partner"
          label="Supplier's EDI id"
          required
          hint="Their GLN or the id they send in the interchange header."
          error={shown("partnerId")}
        >
          <Input
            id="edi-partner"
            value={form.partnerId}
            onChange={(event) => set({ partnerId: event.target.value })}
            aria-invalid={Boolean(shown("partnerId"))}
            placeholder="e.g. 8841234500005"
            autoCapitalize="characters"
          />
        </Field>
        <Field
          id="edi-our"
          label="Our EDI id"
          hint="How the supplier addresses us. Leave empty to accept any."
          error={shown("ourId")}
        >
          <Input
            id="edi-our"
            value={form.ourId}
            onChange={(event) => set({ ourId: event.target.value })}
            aria-invalid={Boolean(shown("ourId"))}
            autoCapitalize="characters"
          />
        </Field>
      </FormSection>
      <FormSection
        title="Sending orders"
        description="Orders, cancellations and receipt advice are pushed to the supplier's address, or the supplier's system collects them."
      >
        <Field
          id="edi-url"
          label="Push address"
          hint="The supplier's https:// address. Leave empty when the supplier collects them."
          error={shown("outboundUrl")}
        >
          <Input
            id="edi-url"
            type="url"
            inputMode="url"
            value={form.outboundUrl}
            onChange={(event) => set({ outboundUrl: event.target.value })}
            aria-invalid={Boolean(shown("outboundUrl"))}
            placeholder="https://"
          />
        </Field>
        <div className="md:col-span-2">
          <SwitchRow
            id="edi-prices"
            label="Send our agreed costs on orders"
            description="Turn off when the supplier prices orders itself."
            checked={form.sendPrices}
            onCheckedChange={(sendPrices) => set({ sendPrices })}
            disabled={disabled}
          />
        </div>
      </FormSection>
      <FormSection
        title="Where it may call from"
        description="Only these addresses may send to us with the EDI key. Leave empty to allow any."
      >
        <Field
          id="edi-ips"
          label="Allowed IP addresses"
          hint="One a line, or separated by commas."
          error={shown("allowedIps")}
          className="md:col-span-2"
        >
          <Textarea
            id="edi-ips"
            value={form.allowedIps}
            onChange={(event) => set({ allowedIps: event.target.value })}
            aria-invalid={Boolean(shown("allowedIps"))}
            rows={3}
            className="font-mono"
          />
        </Field>
      </FormSection>
    </fieldset>
  );
}

/**
 * The credentials, shown once each: the EDI key, then the signing secret. `onDone` runs after the
 * last one is closed.
 */
function CredentialsDialogs({
  credentials,
  onDone,
}: {
  credentials: EdiConnectionCredentialsDto | null;
  onDone: () => void;
}) {
  const [keySeen, setKeySeen] = useState(false);
  const key = credentials?.key ?? null;
  const secret = credentials?.signingSecret ?? null;
  const showKey = key !== null && !keySeen;
  const both = key !== null && secret !== null;
  const finish = () => {
    setKeySeen(false);
    onDone();
  };
  return (
    <>
      <SecretDialog
        open={credentials !== null && showKey}
        onOpenChange={(open) => {
          if (open) return;
          if (secret) setKeySeen(true);
          else finish();
        }}
        title={both ? "Step 1 of 2: the EDI key" : "New EDI key"}
        description={`${credentials?.connection.supplier.name ?? "The supplier"}'s system sends it as "Authorization: Bearer <key>". The old key, if any, no longer works.`}
        secret={key}
        what="EDI key"
        advice="You will not see this key again. Give it to the supplier's EDI team over a safe channel. If it is lost, issue a new key on the connection's page."
      />
      <SecretDialog
        open={credentials !== null && secret !== null && !showKey}
        onOpenChange={(open) => {
          if (!open) finish();
        }}
        title={both ? "Step 2 of 2: the signing secret" : "New signing secret"}
        description="Orders we push are signed with it, so the supplier's system can check they come from us. It is only used when orders are pushed."
        secret={secret}
        what="signing secret"
        advice="You will not see this secret again. Pushed messages are signed with the new secret from now on."
      />
    </>
  );
}

export function EdiConnectionNew({ supplierId }: { supplierId?: string }) {
  const router = useRouter();
  const preset = useSupplier(supplierId ?? "", Boolean(supplierId));
  if (supplierId && preset.isPending)
    return (
      <>
        <PageHeader title="Connect a supplier" breadcrumbs={[CRUMB, { label: "New" }]} />
        <PageSkeleton />
      </>
    );
  return (
    <ConnectionCreate
      supplier={preset.data ?? null}
      onCancel={() => router.push(supplierId ? `/suppliers/${supplierId}` : EDI_PATH)}
    />
  );
}

function ConnectionCreate({
  supplier: preset,
  onCancel,
}: {
  supplier: Pick<SupplierDto, "id" | "name"> | null;
  onCancel: () => void;
}) {
  const router = useRouter();
  const mutation = useEdiMutation<EdiConnectionCredentialsDto>();
  const [id, setId] = useState(uuidv7);
  const [supplier, setSupplier] = useState(preset);
  const [form, setForm] = useState<ConnectionForm>({
    ...EMPTY_CONNECTION,
    supplierId: preset?.id ?? "",
  });
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [created, setCreated] = useState<EdiConnectionCredentialsDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const existing = useSupplierEdiConnection(form.supplierId);
  const problems = { ...connectionProblems(form), ...fieldErrorsOf(mutation.error) };
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<ConnectionForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const already = form.supplierId && existing.data ? existing.data : null;
  return (
    <>
      <PageHeader title="Connect a supplier" breadcrumbs={[CRUMB, { label: "New" }]} />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          const local = connectionProblems(form);
          if (Object.keys(local).length > 0 || already) {
            setFormError("Check the fields marked in red.");
            return;
          }
          setFormError(null);
          mutation.mutate(
            { method: "post", path: "/edi/connections", body: connectionBody(id, form) },
            {
              onSuccess: (result) => setCreated(result),
              onError: (error) => {
                setId(uuidv7());
                setFormError(errorMessage(error));
              },
            },
          );
        }}
        dirty={touched && !created}
        pending={mutation.isPending}
        submitLabel="Connect and issue the key"
        onCancel={onCancel}
        error={<FormError message={formError} />}
      >
        {already ? (
          <Alert tone="warning" title={`${already.supplier.name} is already connected`}>
            A supplier has one EDI connection.{" "}
            <Link href={connectionHref(already.id)} className="underline">
              Open its connection
            </Link>{" "}
            to change it.
          </Alert>
        ) : null}
        <ConnectionFields
          form={form}
          set={set}
          shown={shown}
          supplierChoice={
            <Field id="edi-supplier" label="Supplier" required error={shown("supplierId")}>
              <EntityPicker<SupplierListItemDto>
                create={CREATE_SUPPLIER}
                id="edi-supplier"
                value={null}
                onChange={(value) => {
                  setSupplier(value ? { id: value.id, name: value.name } : null);
                  set({ supplierId: value?.id ?? "", actingUserId: "" });
                }}
                search={searchSuppliers}
                getKey={(value) => value.id}
                renderOption={(value) => `${value.name} · ${value.code}`}
                renderValue={(value) => value.name}
                placeholder={supplier?.name ?? "Search suppliers"}
                queryKey={["suppliers", "picker"]}
                invalid={Boolean(shown("supplierId"))}
              />
            </Field>
          }
        />
      </FormLayout>
      <CredentialsDialogs
        credentials={created}
        onDone={() => {
          if (created) router.push(connectionHref(created.connection.id));
        }}
      />
    </>
  );
}

// Connection page -------------------------------------------------------------------------------

export function EdiConnectionPage({ id }: { id: string }) {
  const query = useEdiConnection(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="EDI connection" breadcrumbs={[CRUMB]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <ConnectionDocument connection={query.data} />;
}

type Pending = "off" | "on" | "key" | "secret" | null;

function ConnectionDocument({ connection }: { connection: EdiConnectionDto }) {
  const { can } = useSession();
  const canManage = can("supplier.edi.manage");
  const mutation = useEdiMutation<EdiConnectionDto>();
  const rotate = useEdiMutation<EdiConnectionCredentialsDto>();
  const [pending, setPending] = useState<Pending>(null);
  const [credentials, setCredentials] = useState<EdiConnectionCredentialsDto | null>(null);
  const name = connection.supplier.name;
  const base = `/edi/connections/${encodeURIComponent(connection.id)}`;
  const turn = (isActive: boolean, reason: string) =>
    mutation.mutate(
      {
        method: "patch",
        path: base,
        body: isActive ? { isActive } : { isActive, reason: reason.trim() },
      },
      {
        onSuccess: () => {
          setPending(null);
          toast.success(isActive ? `EDI with ${name} is on` : `EDI with ${name} is switched off`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const reissue = (what: "key" | "secret") =>
    rotate.mutate(
      { method: "post", path: `${base}/rotate-${what}` },
      {
        onSuccess: (result) => {
          setPending(null);
          setCredentials(result);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <>
      <DocumentPage
        title={`EDI with ${name}`}
        breadcrumbs={[CRUMB, { label: name }]}
        status={<ConnectionStatusBadge connection={connection} />}
        facts={[
          {
            label: "Supplier",
            value: (
              <Link href={`/suppliers/${connection.supplier.id}`} className="hover:underline">
                {name}
              </Link>
            ),
          },
          { label: "Format", value: EDI_FORMAT_LABELS[connection.format] },
          { label: "Orders", value: modeText(connection) },
          {
            label: "Key",
            value: <span className="font-mono text-xs">{connection.keyPrefix}</span>,
          },
          { label: "Last received", value: lastText(connection.lastInboundAt, "Nothing yet") },
          { label: "Last sent", value: lastText(connection.lastOutboundAt, "Nothing yet") },
          { label: "Waiting to go", value: <BacklogBadge connection={connection} /> },
        ]}
        actions={
          canManage
            ? [
                { label: "Issue a new EDI key", icon: KeyRound, onSelect: () => setPending("key") },
                { label: "Rotate the signing secret", onSelect: () => setPending("secret") },
                connection.isActive
                  ? { label: "Switch off", destructive: true, onSelect: () => setPending("off") }
                  : { label: "Switch on", onSelect: () => setPending("on") },
              ]
            : []
        }
        tabs={[
          {
            value: "messages",
            label: "Messages",
            content: (
              <div className="flex flex-col gap-4">
                <ConnectionAlerts connection={connection} onSwitchOn={() => setPending("on")} />
                <EdiMessagesTable
                  screen="purchasing.edi.connection-messages"
                  fixedQuery={{ connectionId: connection.id }}
                  exportName={`edi-${connection.supplier.code}-messages`}
                />
              </div>
            ),
          },
          {
            value: "settings",
            label: "Settings",
            content: <EditConnection connection={connection} canManage={canManage} />,
          },
          {
            value: "connect",
            label: "How to connect",
            content: <ConnectHelp connection={connection} />,
          },
        ]}
        timeline={{ entityType: "edi_connection", entityId: connection.id }}
      />
      <ConfirmDialog
        open={pending === "off"}
        onOpenChange={(open) => setPending(open ? "off" : null)}
        title={`Switch off EDI with ${name}?`}
        description="The supplier's system can no longer send to us, and nothing more is sent to it. Messages already waiting stay waiting until it is switched on again."
        confirmLabel="Switch off"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) => turn(false, reason)}
      />
      <ConfirmDialog
        open={pending === "on"}
        onOpenChange={(open) => setPending(open ? "on" : null)}
        title={`Switch on EDI with ${name}?`}
        description="The supplier's system may send again with its key, and waiting messages go out."
        confirmLabel="Switch on"
        pending={mutation.isPending}
        onConfirm={() => turn(true, "")}
      />
      <ConfirmDialog
        open={pending === "key"}
        onOpenChange={(open) => setPending(open ? "key" : null)}
        title="Issue a new EDI key?"
        description="The current key stops working at once. The supplier's system needs the new key before it can send again."
        confirmLabel="Issue a new key"
        destructive
        pending={rotate.isPending}
        onConfirm={() => reissue("key")}
      />
      <ConfirmDialog
        open={pending === "secret"}
        onOpenChange={(open) => setPending(open ? "secret" : null)}
        title="Rotate the signing secret?"
        description="Pushed messages are signed with the new secret from now on. Give it to the supplier's system first, or it will refuse them."
        confirmLabel="Rotate"
        pending={rotate.isPending}
        onConfirm={() => reissue("secret")}
      />
      <CredentialsDialogs credentials={credentials} onDone={() => setCredentials(null)} />
    </>
  );
}

function ConnectionAlerts({
  connection,
  onSwitchOn,
}: {
  connection: EdiConnectionDto;
  onSwitchOn: () => void;
}) {
  const { can } = useSession();
  return (
    <>
      {connection.isActive ? null : (
        <Alert tone="destructive" title="Switched off">
          <p>{connection.disabledReason ?? "No reason was given."}</p>
          {can("supplier.edi.manage") ? (
            <Button className="mt-2" size="sm" onClick={onSwitchOn}>
              Switch on
            </Button>
          ) : null}
        </Alert>
      )}
      {connection.actingUser.isActive ? null : (
        <Alert tone="warning" title={`${connection.actingUser.name} is switched off`}>
          The supplier&apos;s system acts as this portal user, so everything it sends is refused.
          Choose another portal user on the Settings tab.
        </Alert>
      )}
      {connection.backlog.gaveUp > 0 ? (
        <Alert tone="warning" title="Some messages were given up">
          The supplier&apos;s address did not accept them after every retry. Fix the address or ask
          the supplier, then open a message and send it again.
        </Alert>
      ) : null}
    </>
  );
}

function EditConnection({
  connection,
  canManage,
}: {
  connection: EdiConnectionDto;
  canManage: boolean;
}) {
  // Re-key on save so the form starts from what was stored.
  return (
    <EditConnectionForm key={connection.updatedAt} connection={connection} canManage={canManage} />
  );
}

function EditConnectionForm({
  connection,
  canManage,
}: {
  connection: EdiConnectionDto;
  canManage: boolean;
}) {
  const mutation = useEdiMutation<EdiConnectionDto>();
  const [form, setForm] = useState<ConnectionForm>(() => formFromConnection(connection));
  const [tried, setTried] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = { ...connectionProblems(form), ...fieldErrorsOf(mutation.error) };
  const patch = connectionPatch(connection, form);
  const changed = Object.keys(patch).length > 0;
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const supplierShown = (
    <Field id="edi-supplier" label="Supplier">
      <Input id="edi-supplier" value={connection.supplier.name} readOnly disabled />
    </Field>
  );
  if (!canManage)
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="info" title="Read only">
          Ask for the “Set up supplier EDI connections” permission to change the connection.
        </Alert>
        <ConnectionFields
          form={form}
          set={() => undefined}
          shown={() => undefined}
          supplierChoice={supplierShown}
          disabled
        />
      </div>
    );
  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(connectionProblems(form)).length > 0) {
          setFormError("Check the fields marked in red.");
          return;
        }
        setFormError(null);
        mutation.mutate(
          {
            method: "patch",
            path: `/edi/connections/${encodeURIComponent(connection.id)}`,
            body: patch,
          },
          {
            onSuccess: () => toast.success(`EDI with ${connection.supplier.name} saved`),
            onError: (error) => setFormError(errorMessage(error)),
          },
        );
      }}
      dirty={changed}
      pending={mutation.isPending}
      submitLabel="Save changes"
      error={<FormError message={formError} />}
    >
      <ConnectionFields
        form={form}
        set={(next) => setForm((current) => ({ ...current, ...next }))}
        shown={shown}
        supplierChoice={supplierShown}
      />
    </FormLayout>
  );
}

// Help ------------------------------------------------------------------------------------------

function Endpoint({
  method,
  path,
  children,
}: {
  method: string;
  path: string;
  children: ReactNode;
}) {
  return (
    <>
      <dt className="font-mono text-xs">
        {method} {path}
      </dt>
      <dd>{children}</dd>
    </>
  );
}

function ConnectHelp({ connection }: { connection: EdiConnectionDto }) {
  const edifact = connection.format === "edifact";
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>What the supplier&apos;s system calls</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>
            Every call sends the EDI key as{" "}
            <span className="font-mono">Authorization: Bearer {EDI_KEY_PREFIX}…</span>
            {connection.allowedIps.length > 0
              ? `, from one of the ${connection.allowedIps.length} allowed addresses`
              : ""}
            . The key opens nothing but these addresses under{" "}
            <span className="font-mono">/api/v1/edi-partner</span>:
          </p>
          <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-4">
            <Endpoint method="POST" path="/inbox">
              An order response, despatch advice or invoice:{" "}
              {edifact ? (
                <>
                  one EDIFACT interchange sent as{" "}
                  <span className="font-mono">{EDIFACT_CONTENT_TYPE}</span>, its UNB sender{" "}
                  <span className="font-mono">{connection.partnerId}</span>
                  {connection.ourId ? (
                    <>
                      {" "}
                      and recipient <span className="font-mono">{connection.ourId}</span>
                    </>
                  ) : null}
                  .
                </>
              ) : (
                "one JSON document, money in paisa and quantities in milli-units."
              )}{" "}
              Each document is processed once; sending it again returns the earlier result.
            </Endpoint>
            {connection.mode === "pull" ? (
              <Endpoint method="GET" path="/outbox">
                Orders, cancellations and receipt advice not yet acknowledged. Collecting them marks
                them delivered.
              </Endpoint>
            ) : null}
            <Endpoint method="POST" path="/outbox/:id/ack">
              Confirms a message we sent, with the supplier&apos;s own reference if it has one.
            </Endpoint>
          </dl>
        </CardContent>
      </Card>
      {connection.mode === "push" ? (
        <Card>
          <CardHeader>
            <CardTitle>What we push</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <p>
              Each order, cancellation and receipt advice is POSTed to{" "}
              <span className="font-mono break-all">{connection.outboundUrl}</span>, signed like our
              webhooks: <span className="font-mono">{WEBHOOK_TIMESTAMP_HEADER}</span> and{" "}
              <span className="font-mono">{WEBHOOK_SIGNATURE_HEADER}</span> (
              <span className="font-mono">v1=</span> and the HMAC-SHA256 of the timestamp, a dot and
              the body, keyed with the signing secret).
            </p>
            <p>
              Anything but a 2xx answer is tried again over about a day, then given up, and
              purchasing is told.
            </p>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>The documents</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          <p>
            Lines name our order line by its number; without one, the product&apos;s barcode, then
            its SKU. A line that matches more than one product is refused. A broken message is
            refused on its own, with the reason in the message log.
          </p>
          <p className="mt-2">
            <Link href={`${EDI_MESSAGES_PATH}`} className="underline">
              Open the message log
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// On the supplier's page ------------------------------------------------------------------------

/** SRM-12: the supplier's EDI connection, or setting one up. */
export function SupplierEdiTab({ supplierId }: { supplierId: string }) {
  const { can } = useSession();
  const query = useSupplierEdiConnection(supplierId);
  if (query.isPending) return <Skeleton className="h-32" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const connection = query.data;
  if (!connection)
    return (
      <EmptyState
        icon={Cable}
        title="Not connected by EDI"
        description="Large suppliers can send despatch advice and invoices from their own system and receive our orders automatically."
        action={can("supplier.edi.manage") ? <AddButton supplierId={supplierId} /> : undefined}
      />
    );
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>EDI connection</CardTitle>
        <ConnectionStatusBadge connection={connection} />
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <dl className="grid gap-2 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Format</dt>
            <dd>{EDI_FORMAT_LABELS[connection.format]}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Orders</dt>
            <dd>{modeText(connection)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last received</dt>
            <dd>{lastText(connection.lastInboundAt, "Nothing yet")}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Waiting to go</dt>
            <dd>
              <BacklogBadge connection={connection} />
            </dd>
          </div>
        </dl>
        <div>
          <Button asChild variant="outline" size="sm">
            <Link href={connectionHref(connection.id)}>Open the EDI connection</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
