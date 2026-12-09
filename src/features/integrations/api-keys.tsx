"use client";

import {
  API_KEY_SCOPES,
  permissionInfo,
  uuidv7,
  type ApiKeyDto,
  type ApiKeyScope,
  type IssuedApiKeyDto,
  type Permission,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { KeyRound, Plus } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SecretDialog } from "@/features/settings/secret-dialog";
import { CheckboxList, SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  API_KEY_STATUS_LABELS,
  API_KEY_STATUS_TONES,
  apiKeyBody,
  apiKeyProblems,
  EMPTY_API_KEY,
  EXPIRY_CHOICES,
  MAX_KEY_DAYS,
  scopeGroups,
  scopesText,
  type ApiKeyForm,
  type ExpiryChoice,
} from "./api-key-model";
import { API_KEYS, integrationKeys, useApiKey, useIntegrationMutation } from "./api";

/**
 * INT-05 (D-183): API keys let a connected system (accounting, an ERP, a marketplace) call the
 * API. A key acts with the rights it was given, and never more than its issuer still holds; it is
 * shown once when issued and only its prefix afterwards.
 */

export function ApiKeyStatusBadge({ status }: { status: ApiKeyDto["status"] }) {
  return <Badge tone={API_KEY_STATUS_TONES[status]}>{API_KEY_STATUS_LABELS[status]}</Badge>;
}

const expiresText = (key: Pick<ApiKeyDto, "expiresAt">) =>
  key.expiresAt ? formatDate(key.expiresAt) : "Never";
const lastUsedText = (key: Pick<ApiKeyDto, "lastUsedAt">) =>
  key.lastUsedAt ? formatDateTime(key.lastUsedAt) : "Not used yet";
const branchesText = (key: Pick<ApiKeyDto, "branches">) =>
  key.branches ? key.branches.map((branch) => branch.name).join(", ") : "Every branch";

// List ------------------------------------------------------------------------------------------

const columns: ColumnDef<ApiKeyDto>[] = [
  {
    id: "name",
    header: "Name",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Name", sortField: "name", csv: (key) => key.name },
  },
  {
    id: "prefix",
    header: "Key",
    cell: ({ row }) => (
      <span className="font-mono text-xs whitespace-nowrap">{row.original.displayPrefix}</span>
    ),
    meta: { label: "Key", csv: (key) => key.displayPrefix },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ApiKeyStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (key) => API_KEY_STATUS_LABELS[key.status] },
  },
  {
    id: "rights",
    header: "Rights",
    cell: ({ row }) => scopesText(row.original),
    meta: { label: "Rights", lowPriority: true, csv: (key) => key.scopes.join(" ") },
  },
  {
    id: "lastUsedAt",
    header: "Last used",
    cell: ({ row }) => lastUsedText(row.original),
    meta: { label: "Last used", sortField: "lastUsedAt", csv: (key) => key.lastUsedAt ?? "" },
  },
  {
    id: "expiresAt",
    header: "Expires",
    cell: ({ row }) => expiresText(row.original),
    meta: { label: "Expires", lowPriority: true, csv: (key) => key.expiresAt ?? "" },
  },
];

function IssueButton() {
  return (
    <Button asChild>
      <Link href={`${API_KEYS}/new`}>
        <Plus aria-hidden />
        Issue API key
      </Link>
    </Button>
  );
}

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
  { value: "revoked", label: "Revoked" },
  { value: "all", label: "Any status" },
];

export function ApiKeysList() {
  const router = useRouter();
  const screen = useListScreen<ApiKeyDto>({
    screen: "settings.api-keys",
    path: "/api-keys",
    queryKey: (query) => [...integrationKeys.apiKeys, "list", query],
    sort: "-createdAt",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="API keys"
        description="Keys that let another system (accounting, an ERP, a marketplace) use SuperShop with the rights you give it."
        primaryAction={<IssueButton />}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(key) => key.id}
        onOpen={(key) => router.push(`${API_KEYS}/${key.id}`)}
        caption="API keys"
        exportName="api-keys"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name or key prefix",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: STATUS_OPTIONS,
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(key) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{key.name}</span>
              <ApiKeyStatusBadge status={key.status} />
            </div>
            <span className="font-mono text-xs">{key.displayPrefix}</span>
            <span className="text-xs text-muted-foreground">
              {scopesText(key)} · last used {lastUsedText(key).toLowerCase()}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={KeyRound}
            title={screen.filtered ? "No API keys match" : "No API keys"}
            description={
              screen.filtered
                ? "Try another status or clear the filters."
                : "Issue a key when another system needs to read or send data."
            }
            action={screen.filtered ? undefined : <IssueButton />}
          />
        }
      />
    </>
  );
}

// Issue -----------------------------------------------------------------------------------------

/** The rights, grouped; one the issuer lacks cannot be ticked. */
function ScopePicker({
  value,
  onChange,
  error,
}: {
  value: readonly string[];
  onChange: (scopes: string[]) => void;
  error: string | undefined;
}) {
  const { can } = useSession();
  const held = (scope: ApiKeyScope) => can(scope as Permission);
  const groups = scopeGroups(held);
  const holdable = API_KEY_SCOPES.filter(held);
  const readOnly = holdable.filter(
    (scope) => scope.endsWith(".view") || scope.startsWith("report."),
  );
  return (
    <div className="flex flex-col gap-4 md:col-span-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(readOnly)}>
          Read-only rights
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(holdable)}>
          Every right I hold
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange([])}>
          Clear
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
      {groups.map((group) => {
        const keys = group.scopes.map((scope) => scope.value as string);
        return (
          <div key={group.key} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{group.label}</h3>
            <CheckboxList
              id={`key-scope-${group.key}`}
              legend={group.label}
              columns
              value={value.filter((scope) => keys.includes(scope))}
              onChange={(chosen) =>
                onChange([...value.filter((scope) => !keys.includes(scope)), ...chosen])
              }
              options={group.scopes.map((scope) => ({
                value: scope.value,
                label: scope.label,
                description: scope.held ? undefined : "You do not have this right yourself",
                disabled: !scope.held,
              }))}
            />
          </div>
        );
      })}
    </div>
  );
}

export function BranchChoice({
  id,
  allBranches,
  branchIds,
  onChange,
  error,
  allLabel,
  allDescription,
}: {
  id: string;
  allBranches: boolean;
  branchIds: readonly string[];
  onChange: (patch: { allBranches?: boolean; branchIds?: string[] }) => void;
  error: string | undefined;
  allLabel: string;
  allDescription: string;
}) {
  return (
    <div className="flex flex-col gap-3 md:col-span-2">
      <SwitchRow
        id={`${id}-all`}
        label={allLabel}
        description={allDescription}
        checked={allBranches}
        onCheckedChange={(checked) => onChange({ allBranches: checked })}
      />
      {allBranches ? null : (
        <BranchList
          id={id}
          value={branchIds}
          onChange={(next) => onChange({ branchIds: next })}
          error={error}
        />
      )}
    </div>
  );
}

function BranchList({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: readonly string[];
  onChange: (branchIds: string[]) => void;
  error: string | undefined;
}) {
  const branches = useAllBranches("active");
  if (branches.isPending) return <Skeleton className="h-24" />;
  return (
    <CheckboxList
      id={id}
      legend="Branches"
      columns
      value={value}
      onChange={onChange}
      error={error}
      empty="No active branches."
      options={(branches.data ?? []).map((branch) => ({
        value: branch.id,
        label: (
          <>
            <span className="font-mono">{branch.code}</span> · {branch.name}
          </>
        ),
      }))}
    />
  );
}

export function ApiKeyNew() {
  const router = useRouter();
  const mutation = useIntegrationMutation<IssuedApiKeyDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<ApiKeyForm>(EMPTY_API_KEY);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [issued, setIssued] = useState<IssuedApiKeyDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = apiKeyProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<ApiKeyForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  return (
    <>
      <PageHeader
        title="Issue API key"
        breadcrumbs={[{ label: "API keys", href: API_KEYS }, { label: "New" }]}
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
            { method: "post", path: "/api-keys", body: apiKeyBody(id, form) },
            {
              onSuccess: (key) => setIssued(key),
              onError: (error) => {
                setId(uuidv7());
                setFormError(errorMessage(error));
              },
            },
          );
        }}
        dirty={touched && !issued}
        pending={mutation.isPending}
        submitLabel="Issue key"
        onCancel={() => router.push(API_KEYS)}
        error={<FormError message={formError} />}
      >
        <FormSection
          title="The key"
          description="Name it after the system that will use it, so you know what breaks if you revoke it."
        >
          <Field id="key-name" label="Name" required error={shown("name")}>
            <Input
              id="key-name"
              value={form.name}
              onChange={(event) => set({ name: event.target.value })}
              aria-invalid={Boolean(shown("name"))}
              placeholder="e.g. Accounting sync"
            />
          </Field>
          <Field id="key-expiry" label="Stops working after" required>
            <SelectControl
              id="key-expiry"
              value={form.expiry}
              onChange={(expiry) => set({ expiry: expiry as ExpiryChoice })}
              options={EXPIRY_CHOICES.map((choice) => ({ ...choice }))}
              placeholder="Choose"
            />
          </Field>
          {form.expiry === "custom" ? (
            <Field
              id="key-days"
              label="Days"
              required
              hint={`1 to ${MAX_KEY_DAYS}`}
              error={shown("customDays")}
            >
              <Input
                id="key-days"
                inputMode="numeric"
                value={form.customDays}
                onChange={(event) => set({ customDays: event.target.value })}
                aria-invalid={Boolean(shown("customDays"))}
              />
            </Field>
          ) : null}
          {form.expiry === "none" ? (
            <Alert tone="warning" title="A key that never expires" className="md:col-span-2">
              If it leaks it works until someone revokes it. Prefer a year and issue a new key
              before it runs out.
            </Alert>
          ) : null}
        </FormSection>
        <FormSection
          title="What it may do"
          description="Give only what the system needs. A key never has more rights than you, and loses any right you lose."
        >
          <ScopePicker
            value={form.scopes}
            onChange={(scopes) => set({ scopes })}
            error={shown("scopes")}
          />
        </FormSection>
        <FormSection title="Where">
          <BranchChoice
            id="key-branches"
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
            allDescription="Turn off to limit the key to some branches."
          />
          <Field
            id="key-ips"
            label="Only from these IP addresses"
            hint="Exact addresses, separated by commas or new lines. Leave empty to allow any address."
            error={shown("allowedIps")}
            className="md:col-span-2"
          >
            <Textarea
              id="key-ips"
              rows={3}
              value={form.allowedIps}
              onChange={(event) => set({ allowedIps: event.target.value })}
              aria-invalid={Boolean(shown("allowedIps"))}
              placeholder="203.0.113.10"
            />
          </Field>
        </FormSection>
      </FormLayout>
      <SecretDialog
        open={issued !== null}
        onOpenChange={(open) => {
          if (!open && issued) router.push(`${API_KEYS}/${issued.id}`);
        }}
        title={`API key ${issued?.name ?? ""} issued`}
        description="Send it as a bearer token: Authorization: Bearer <key>."
        secret={issued?.key ?? null}
        what="API key"
        advice="You will not see this key again. Store it in the other system's secret settings; if it is lost, revoke it and issue a new one."
      />
    </>
  );
}

// Key page --------------------------------------------------------------------------------------

export function ApiKeyPage({ id }: { id: string }) {
  const query = useApiKey(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="API key" breadcrumbs={[{ label: "API keys", href: API_KEYS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <ApiKeyDocument apiKey={query.data} />;
}

function ApiKeyDocument({ apiKey }: { apiKey: ApiKeyDto }) {
  const mutation = useIntegrationMutation<ApiKeyDto>();
  const [revoking, setRevoking] = useState(false);
  return (
    <>
      <DocumentPage
        title={apiKey.name}
        breadcrumbs={[{ label: "API keys", href: API_KEYS }, { label: apiKey.name }]}
        status={<ApiKeyStatusBadge status={apiKey.status} />}
        facts={[
          {
            label: "Key",
            value: <span className="font-mono text-xs">{apiKey.displayPrefix}</span>,
          },
          { label: "Expires", value: expiresText(apiKey) },
          { label: "Last used", value: lastUsedText(apiKey) },
        ]}
        primaryAction={
          apiKey.status === "active" ? (
            <Button variant="destructive" onClick={() => setRevoking(true)}>
              Revoke
            </Button>
          ) : undefined
        }
        tabs={[{ value: "details", label: "Details", content: <ApiKeyDetails apiKey={apiKey} /> }]}
        timeline={{ entityType: "api_key", entityId: apiKey.id }}
      />
      <ConfirmDialog
        open={revoking}
        onOpenChange={setRevoking}
        title={`Revoke ${apiKey.name}?`}
        description="The key stops working at once. The system using it gets an error until it has a new key."
        confirmLabel="Revoke"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/api-keys/${apiKey.id}/revoke`, body: { reason } },
            {
              onSuccess: () => {
                toast.success(`${apiKey.name} revoked`);
                setRevoking(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

function ApiKeyDetails({ apiKey }: { apiKey: ApiKeyDto }) {
  const groups = scopeGroups(() => true)
    .map((group) => ({
      ...group,
      scopes: group.scopes.filter((scope) => apiKey.scopes.includes(scope.value)),
    }))
    .filter((group) => group.scopes.length > 0);
  return (
    <div className="flex flex-col gap-4">
      {apiKey.status === "revoked" ? (
        <Alert
          tone="destructive"
          title={`Revoked${apiKey.revokedBy ? ` by ${apiKey.revokedBy.name}` : ""}${
            apiKey.revokedAt ? ` on ${formatDateTime(apiKey.revokedAt)}` : ""
          }`}
        >
          {apiKey.revokeReason ?? ""}
        </Alert>
      ) : null}
      {apiKey.status === "expired" ? (
        <Alert tone="info" title="Expired">
          This key stopped working on {expiresText(apiKey)}. Issue a new one if the system still
          needs access.
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Access</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Branches</dt>
              <dd>{branchesText(apiKey)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">IP addresses</dt>
              <dd className="font-mono text-xs break-all">
                {apiKey.allowedIps.length > 0 ? apiKey.allowedIps.join(", ") : "Any address"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Last used from</dt>
              <dd className="font-mono text-xs">{apiKey.lastUsedIp ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Issued</dt>
              <dd>
                {formatDateTime(apiKey.createdAt)} by {apiKey.createdBy.name}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Rights ({apiKey.scopes.length})</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            The key acts as {apiKey.createdBy.name} with only these rights. If they lose a right,
            the key loses it too.
          </p>
          {groups.map((group) => (
            <div key={group.key} className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">{group.label}</h3>
              <ul className="flex flex-col gap-1 text-sm" aria-label={`${group.label} rights`}>
                {group.scopes.map((scope) => (
                  <li key={scope.value}>{permissionInfo(scope.value).label}</li>
                ))}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
