"use client";

import {
  businessDateOf,
  EXPIRY_STATES,
  formatQty,
  LICENCE_KIND_LABELS,
  LICENCE_KINDS,
  milliQty,
  paisa,
  uuidv7,
  type ComplianceDashboardDto,
  type FileDto,
  type LicenceDto,
  type LicenceKind,
  type MilliQty,
  type ScaleDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  ClipboardList,
  FilePlus2,
  FileText,
  Gavel,
  Landmark,
  LayoutDashboard,
  RefreshCw,
  Scale,
  ScrollText,
  Weight,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useLegalEntities } from "@/features/settings/legal-entities";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { EXPIRY_STATE, expiryText, licenceScope } from "./model";

export const complianceKeys = {
  all: ["compliance"] as const,
  list: (kind: string, query: object) => ["compliance", kind, query] as const,
  one: (kind: string, id: string) => ["compliance", kind, "one", id] as const,
};

/** Every compliance write refreshes the module and the audit trail. */
export function useComplianceMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [complianceKeys.all, ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** CMP-01…05: the compliance module's sections. */
export function ComplianceNav() {
  const tabs: SectionTab[] = [
    {
      href: "/compliance",
      label: "Overview",
      icon: LayoutDashboard,
      match: (pathname) => pathname === "/compliance",
    },
    { href: "/compliance/licences", label: "Licences", icon: ScrollText },
    { href: "/compliance/scales", label: "Scales", icon: Weight },
    { href: "/compliance/tasks", label: "Renewals", icon: ClipboardList },
    { href: "/compliance/inspections", label: "Inspections", icon: Gavel },
    { href: "/compliance/calendar", label: "Filing calendar", icon: CalendarClock },
  ];
  return <SectionTabs label="Compliance" tabs={tabs} />;
}

export function ExpiryBadge({ state }: { state: LicenceDto["state"] }) {
  const shown = EXPIRY_STATE[state];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

/** Uploaded scans, as links. */
export function FileLinks({ fileIds }: { fileIds: readonly string[] }) {
  if (fileIds.length === 0)
    return <p className="text-sm text-muted-foreground">No scans attached.</p>;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Scans">
      {fileIds.map((fileId, index) => (
        <li key={fileId}>
          <a
            href={`/api/v1/files/${fileId}/content`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm underline-offset-2 hover:underline"
          >
            <FileText aria-hidden className="size-4" />
            Scan {index + 1}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Attach scans (`document_attachment`), up to ten. */
export function ScansField({
  files,
  onChange,
}: {
  files: readonly FileDto[];
  onChange: (files: FileDto[]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2 md:col-span-2">
      <legend className="mb-1 text-sm font-medium">Scans</legend>
      {files.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Scans attached">
          {files.map((file, index) => (
            <li
              key={file.id}
              className="flex items-center gap-1 rounded-md border py-1 pl-2 text-sm"
            >
              <BadgeCheck aria-hidden className="size-4 text-success-strong" />
              {file.originalName ?? `Scan ${index + 1}`}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${file.originalName ?? `scan ${index + 1}`}`}
                onClick={() => onChange(files.filter((entry) => entry.id !== file.id))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {files.length < 10 ? (
        <div>
          <ImageUploadButton
            purpose="document_attachment"
            onUploaded={(file) => onChange([...files, file])}
          >
            <FilePlus2 aria-hidden />
            Attach a scan
          </ImageUploadButton>
        </div>
      ) : null}
    </fieldset>
  );
}

// CMP-02: overview --------------------------------------------------------------------------------

/** CMP-02: what needs attention — expired licences and scales by site, renewals, fines, filings. */
export function ComplianceOverview() {
  const dashboard = useQuery({
    queryKey: complianceKeys.list("dashboard", {}),
    queryFn: () => api.get<ComplianceDashboardDto>("/compliance/dashboard"),
  });
  return (
    <>
      <PageHeader
        title="Compliance"
        description="Licences, weighing scales, inspections and tax filings across the business: what has lapsed, what is due, and who is on it."
      />
      {dashboard.isPending ? (
        <PageSkeleton rows={3} />
      ) : dashboard.isError ? (
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      ) : (
        <OverviewBody data={dashboard.data} />
      )}
    </>
  );
}

function OverviewBody({ data }: { data: ComplianceDashboardDto }) {
  const { counts } = data;
  const cards: {
    label: string;
    value: string;
    href: string;
    tone: "danger" | "warn" | "plain";
    icon: typeof Scale;
  }[] = [
    {
      label: "Licences expired",
      value: String(counts.licencesExpired),
      href: "/compliance/licences?state=expired",
      tone: counts.licencesExpired > 0 ? "danger" : "plain",
      icon: ScrollText,
    },
    {
      label: "Licences to renew soon",
      value: String(counts.licencesExpiring),
      href: "/compliance/licences?state=expiring",
      tone: counts.licencesExpiring > 0 ? "warn" : "plain",
      icon: ScrollText,
    },
    {
      label: "Scales out of verification",
      value: String(counts.scalesExpired),
      href: "/compliance/scales?state=expired",
      tone: counts.scalesExpired > 0 ? "danger" : "plain",
      icon: Weight,
    },
    {
      label: "Scales to verify soon",
      value: String(counts.scalesExpiring),
      href: "/compliance/scales?state=expiring",
      tone: counts.scalesExpiring > 0 ? "warn" : "plain",
      icon: Weight,
    },
    {
      label: "Renewal tasks open",
      value: `${counts.openTasks}${counts.overdueTasks > 0 ? ` (${counts.overdueTasks} overdue)` : ""}`,
      href: "/compliance/tasks",
      tone: counts.overdueTasks > 0 ? "danger" : counts.openTasks > 0 ? "warn" : "plain",
      icon: ClipboardList,
    },
    {
      label: "Fines unpaid",
      value: String(counts.unpaidFines),
      href: "/compliance/inspections?unpaid=true",
      tone: counts.unpaidFines > 0 ? "danger" : "plain",
      icon: Gavel,
    },
    {
      label: "Inspection follow-ups due",
      value: String(counts.followUpsDue),
      href: "/compliance/inspections",
      tone: counts.followUpsDue > 0 ? "warn" : "plain",
      icon: Gavel,
    },
    {
      label: "Filings overdue",
      value: String(counts.overdueFilings),
      href: "/compliance/calendar",
      tone: counts.overdueFilings > 0 ? "danger" : "plain",
      icon: Landmark,
    },
  ];
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="At a glance">
        {cards.map((card) => (
          <li key={card.label}>
            <Link
              href={card.href}
              className={`flex h-full flex-col gap-1 rounded-lg border p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${
                card.tone === "danger"
                  ? "border-destructive/40 bg-destructive-soft"
                  : card.tone === "warn"
                    ? "border-warning/50 bg-warning-soft"
                    : "bg-card"
              }`}
            >
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <card.icon aria-hidden className="size-4" />
                {card.label}
              </span>
              <span className="text-2xl font-semibold tabular-nums">{card.value}</span>
            </Link>
          </li>
        ))}
      </ul>
      {counts.unpaidFinesPaisa > 0 ? (
        <p className="text-sm">
          Unpaid fines total{" "}
          <Money value={paisa(counts.unpaidFinesPaisa)} className="font-medium" />.
        </p>
      ) : null}
      <section className="flex flex-col gap-3" aria-labelledby="expired-sites-title">
        <h2 id="expired-sites-title" className="text-lg font-semibold">
          Sites operating with something expired
        </h2>
        {data.expiredSites.length === 0 ? (
          <Alert tone="success" title="Every site's licences and scales are in date" />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2" aria-label="Sites with something expired">
            {data.expiredSites.map((site) => (
              <li
                key={site.branch.id}
                className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-card p-4"
              >
                <span className="flex items-center gap-2 font-medium">
                  <AlertTriangle aria-hidden className="size-4 text-destructive-strong" />
                  {site.branch.code} · {site.branch.name}
                </span>
                <ul className="flex flex-col gap-1 text-sm">
                  {site.licences.map((licence) => (
                    <li key={licence.id}>
                      <Link
                        href={`/compliance/licences/${licence.id}`}
                        className="underline underline-offset-2"
                      >
                        {licence.title}
                      </Link>{" "}
                      <span className="text-muted-foreground">
                        expired {formatDate(licence.expiresOn)}
                      </span>
                    </li>
                  ))}
                  {site.scales.map((scale) => (
                    <li key={scale.id}>
                      <Link
                        href={`/compliance/scales/${scale.id}`}
                        className="underline underline-offset-2"
                      >
                        Scale {scale.serialNo}
                      </Link>{" "}
                      <span className="text-muted-foreground">
                        verification lapsed {formatDate(scale.expiresOn)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

// CMP-01: licences ----------------------------------------------------------------------------------

const licenceRoute = (id: string) => `/compliance/licences/${id}`;

const licenceColumns: ColumnDef<LicenceDto>[] = [
  {
    id: "title",
    header: "Licence",
    cell: ({ row }) => (
      <Link href={licenceRoute(row.original.id)} className="flex min-w-40 flex-col hover:underline">
        <span className="font-medium">{row.original.title}</span>
        <span className="text-xs text-muted-foreground">
          {LICENCE_KIND_LABELS[row.original.kind]} ·{" "}
          <span className="font-mono">{row.original.number}</span>
        </span>
      </Link>
    ),
    meta: { label: "Licence", sortField: "kind", csv: (row) => row.title },
  },
  {
    id: "scope",
    header: "For",
    cell: ({ row }) => licenceScope(row.original),
    meta: { label: "For", csv: (row) => licenceScope(row) },
  },
  {
    id: "expiresOn",
    header: "Expires",
    cell: ({ row }) => expiryText(row.original.expiresOn, row.original.daysToExpiry, formatDate),
    meta: { label: "Expires", sortField: "expiresOn", csv: (row) => row.expiresOn ?? "" },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) =>
      row.original.isActive ? (
        <ExpiryBadge state={row.original.state} />
      ) : (
        <Badge tone="neutral">{row.original.renewedById ? "Renewed" : "Inactive"}</Badge>
      ),
    meta: { label: "State", csv: (row) => EXPIRY_STATE[row.state].label },
  },
];

/** CMP-01: every licence and permit, company-wide and per site, with its expiry. */
export function LicencesList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<LicenceDto>({
    screen: "compliance.licences",
    path: "/compliance/licences",
    queryKey: (query) => complianceKeys.list("licences", query),
    sort: "expiresOn",
    filters: { kind: "", state: "", branchId: "", active: "true" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Licences"
        description="Trade, fire, BFSA, BSTI, DBID and other licences for the company and each site. A renewal task opens before each one expires."
        actions={
          can("compliance.manage")
            ? [
                {
                  label: "Add a licence",
                  icon: FilePlus2,
                  onSelect: () => router.push("/compliance/licences/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={licenceColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(licenceRoute(row.id))}
        caption="Licences"
        exportName="licences"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Any kind" },
                  ...LICENCE_KINDS.map((kind) => ({
                    value: kind,
                    label: LICENCE_KIND_LABELS[kind],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "state",
                label: "State",
                value: state.filters.state ?? "",
                options: [
                  { value: "", label: "Any state" },
                  ...EXPIRY_STATES.map((value) => ({
                    value,
                    label: EXPIRY_STATE[value].label,
                  })),
                ],
                onChange: (value) => update({ state: value }),
              },
              {
                key: "branchId",
                label: "Site",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every site and the company" },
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
                  { value: "true", label: "Current" },
                  { value: "false", label: "Renewed or inactive" },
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
              <span className="font-medium">{row.title}</span>
              {row.isActive ? (
                <ExpiryBadge state={row.state} />
              ) : (
                <Badge tone="neutral">Inactive</Badge>
              )}
            </div>
            <span className="text-sm">{licenceScope(row)}</span>
            <span className="text-sm text-muted-foreground">
              {expiryText(row.expiresOn, row.daysToExpiry, formatDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ScrollText}
            title={screen.filtered ? "No licences match" : "No licences recorded"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add the trade licence and the other permits for the company and each site."
            }
          />
        }
      />
    </>
  );
}

/** CMP-01: add a licence, or record the renewal of one (`?renews=`). */
export function LicenceNew() {
  const router = useRouter();
  const params = useSearchParams();
  const renews = params.get("renews");
  const previous = useQuery({
    queryKey: complianceKeys.one("licences", renews ?? ""),
    queryFn: () => api.get<LicenceDto>(`/compliance/licences/${renews ?? ""}`),
    enabled: Boolean(renews),
  });
  const crumbs = [{ label: "Licences", href: "/compliance/licences" }, { label: "New" }];
  if (renews && (previous.isPending || previous.isError))
    return (
      <>
        <PageHeader title="Renew a licence" breadcrumbs={crumbs} />
        {previous.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={previous.error} onRetry={() => void previous.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader title={renews ? "Renew a licence" : "Add a licence"} breadcrumbs={crumbs} />
      {previous.data ? (
        <Alert tone="info" title={`Renewing ${previous.data.title}`}>
          The old licence ({previous.data.number}) is marked as renewed and its task closed.
        </Alert>
      ) : null}
      <LicenceForm
        previous={previous.data ?? null}
        onDone={(id) => router.push(licenceRoute(id))}
        onCancel={() => router.push(renews ? licenceRoute(renews) : "/compliance/licences")}
      />
    </>
  );
}

function LicenceForm({
  previous,
  onDone,
  onCancel,
}: {
  previous: LicenceDto | null;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const mutation = useComplianceMutation<LicenceDto>();
  const branches = useAllBranches("active");
  const entities = useLegalEntities();
  const [id] = useState(uuidv7);
  const [kind, setKind] = useState<LicenceKind | "">(previous?.kind ?? "");
  const [title, setTitle] = useState(previous?.title ?? "");
  const [number, setNumber] = useState("");
  const [authority, setAuthority] = useState(previous?.authority ?? "");
  const [company, setCompany] = useState(previous ? previous.branch === null : false);
  const [branchId, setBranchId] = useState(previous?.branch?.id ?? "");
  const [entityId, setEntityId] = useState(previous?.legalEntity?.id ?? "");
  const [issuedOn, setIssuedOn] = useState(businessDateOf(new Date()));
  const [expiresOn, setExpiresOn] = useState("");
  const [lead, setLead] = useState(String(previous?.renewalLeadDays ?? 60));
  const [files, setFiles] = useState<FileDto[]>([]);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  return (
    <FormLayout
      dirty={Boolean(kind || title || number)}
      pending={mutation.isPending}
      submitLabel={previous ? "Record the renewal" : "Add licence"}
      onCancel={onCancel}
      error={<FormError message={errors.form || null} />}
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!kind) problems.kind = "Choose the kind";
        if (!title.trim()) problems.title = "Give it a name";
        if (!number.trim()) problems.number = "Enter the licence number";
        if (!company && !branchId) problems.branchId = "Choose the site";
        if (company && !entityId) problems.legalEntityId = "Choose the company";
        if (!/^\d+$/.test(lead.trim()) || Number(lead) < 1 || Number(lead) > 365)
          problems.renewalLeadDays = "1 to 365 days";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          {
            method: "post",
            path: "/compliance/licences",
            body: {
              id,
              kind,
              title: title.trim(),
              number: number.trim(),
              authority: authority.trim() || null,
              legalEntityId: company ? entityId : null,
              branchId: company ? null : branchId,
              issuedOn: issuedOn || null,
              expiresOn: expiresOn || null,
              renewalLeadDays: Number(lead),
              fileIds: files.map((file) => file.id),
              note: note.trim() || null,
              renewsLicenceId: previous?.id ?? null,
            },
          },
          {
            onSuccess: (created) => {
              toast.success(previous ? "Renewal recorded" : `${created.title} added`);
              onDone(created.id);
            },
            onError: (failure) => {
              const fields: Record<string, string> = {};
              if (failure instanceof ApiError)
                for (const issue of failure.fieldErrors) fields[issue.path] ??= issue.message;
              setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
            },
          },
        );
      }}
    >
      <FormSection title="The licence">
        <Field id="licence-kind" label="Kind" required error={errors.kind || undefined}>
          <SelectControl
            id="licence-kind"
            value={kind}
            onChange={(value) => {
              setKind(value as LicenceKind);
              if (!title) setTitle(LICENCE_KIND_LABELS[value as LicenceKind] ?? "");
              set("kind");
            }}
            placeholder="Choose"
            invalid={Boolean(errors.kind)}
            describedById={errors.kind ? "licence-kind-error" : undefined}
            options={LICENCE_KINDS.map((value) => ({ value, label: LICENCE_KIND_LABELS[value] }))}
          />
        </Field>
        <Field id="licence-title" label="Name" required error={errors.title || undefined}>
          <Input
            {...describedBy("licence-title", errors.title || undefined)}
            value={title}
            maxLength={160}
            onChange={(event) => {
              setTitle(event.target.value);
              set("title");
            }}
          />
        </Field>
        <Field id="licence-number" label="Number" required error={errors.number || undefined}>
          <Input
            {...describedBy("licence-number", errors.number || undefined)}
            value={number}
            maxLength={80}
            autoComplete="off"
            className="font-mono"
            onChange={(event) => {
              setNumber(event.target.value);
              set("number");
            }}
          />
        </Field>
        <Field id="licence-authority" label="Issued by" hint="E.g. Dhaka South City Corporation">
          <Input
            id="licence-authority"
            value={authority}
            maxLength={160}
            onChange={(event) => setAuthority(event.target.value)}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm md:col-span-2">
          <Switch checked={company} onCheckedChange={setCompany} disabled={previous !== null} />
          Held by the company, not one site
        </label>
        {company ? (
          <Field
            id="licence-entity"
            label="Company"
            required
            error={errors.legalEntityId || undefined}
          >
            <SelectControl
              id="licence-entity"
              value={entityId}
              onChange={(value) => {
                setEntityId(value);
                set("legalEntityId");
              }}
              placeholder={entities.isPending ? "Loading…" : "Choose"}
              disabled={previous !== null}
              invalid={Boolean(errors.legalEntityId)}
              options={(entities.data ?? []).map((entity) => ({
                value: entity.id,
                label: entity.name,
              }))}
            />
          </Field>
        ) : (
          <Field id="licence-branch" label="Site" required error={errors.branchId || undefined}>
            <SelectControl
              id="licence-branch"
              value={branchId}
              onChange={(value) => {
                setBranchId(value);
                set("branchId");
              }}
              placeholder={branches.isPending ? "Loading…" : "Choose"}
              disabled={previous !== null}
              invalid={Boolean(errors.branchId)}
              describedById={errors.branchId ? "licence-branch-error" : undefined}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
        )}
      </FormSection>
      <FormSection title="Dates and renewal">
        <Field id="licence-issued" label="Issued on">
          <Input
            id="licence-issued"
            type="date"
            value={issuedOn}
            onChange={(event) => setIssuedOn(event.target.value)}
          />
        </Field>
        <Field
          id="licence-expires"
          label="Expires on"
          hint="Leave empty if it does not expire"
          error={errors.expiresOn || undefined}
        >
          <Input
            {...describedBy("licence-expires", errors.expiresOn || undefined)}
            type="date"
            value={expiresOn}
            min={issuedOn || undefined}
            onChange={(event) => {
              setExpiresOn(event.target.value);
              set("expiresOn");
            }}
          />
        </Field>
        <Field
          id="licence-lead"
          label="Open the renewal task"
          hint="Days before it expires"
          error={errors.renewalLeadDays || undefined}
        >
          <Input
            {...describedBy("licence-lead", errors.renewalLeadDays || undefined)}
            inputMode="numeric"
            value={lead}
            onChange={(event) => {
              setLead(event.target.value);
              set("renewalLeadDays");
            }}
          />
        </Field>
        <ScansField files={files} onChange={setFiles} />
        <Field id="licence-note" label="Note" className="md:col-span-2">
          <Textarea
            id="licence-note"
            value={note}
            maxLength={1000}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

/** CMP-01: one licence — its dates, scans and renewal; renew or retire it. */
export function LicencePage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const [retiring, setRetiring] = useState(false);
  const mutation = useComplianceMutation();
  const item = useQuery({
    queryKey: complianceKeys.one("licences", id),
    queryFn: () => api.get<LicenceDto>(`/compliance/licences/${id}`),
  });
  const crumbs = [{ label: "Licences", href: "/compliance/licences" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Licence" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const manage = can("compliance.manage") && data.isActive;
  return (
    <>
      <DocumentPage
        title={data.title}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={
          data.isActive ? (
            <ExpiryBadge state={data.state} />
          ) : (
            <Badge tone="neutral">{data.renewedById ? "Renewed" : "Inactive"}</Badge>
          )
        }
        facts={[
          { label: "Kind", value: LICENCE_KIND_LABELS[data.kind] },
          { label: "Number", value: <span className="font-mono">{data.number}</span> },
          { label: "For", value: licenceScope(data) },
          { label: "Expiry", value: expiryText(data.expiresOn, data.daysToExpiry, formatDate) },
        ]}
        primaryAction={
          manage ? (
            <Button onClick={() => router.push(`/compliance/licences/new?renews=${data.id}`)}>
              <RefreshCw aria-hidden />
              Record the renewal
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                {
                  label: "Retire this licence",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setRetiring(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "licence",
            label: "Licence",
            content: (
              <div className="flex max-w-2xl flex-col gap-4">
                <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                  <Fact label="Issued by">{data.authority ?? "—"}</Fact>
                  <Fact label="Issued on">{data.issuedOn ? formatDate(data.issuedOn) : "—"}</Fact>
                  <Fact label="Renewal task opens">
                    {data.renewalLeadDays} days before it expires
                  </Fact>
                  <Fact label="Renewal task">
                    {data.openTaskId ? (
                      <Link href="/compliance/tasks" className="underline underline-offset-2">
                        Open
                      </Link>
                    ) : (
                      "None open"
                    )}
                  </Fact>
                  {data.renewsLicenceId ? (
                    <Fact label="Renews">
                      <Link
                        href={licenceRoute(data.renewsLicenceId)}
                        className="underline underline-offset-2"
                      >
                        The previous licence
                      </Link>
                    </Fact>
                  ) : null}
                  {data.renewedById ? (
                    <Fact label="Renewed by">
                      <Link
                        href={licenceRoute(data.renewedById)}
                        className="underline underline-offset-2"
                      >
                        The new licence
                      </Link>
                    </Fact>
                  ) : null}
                </dl>
                <FileLinks fileIds={data.fileIds} />
                {data.note ? <p className="text-sm">{data.note}</p> : null}
                <p className="text-sm text-muted-foreground">
                  Recorded {formatDateTime(data.createdAt)}
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "licence", entityId: data.id }}
      />
      <ConfirmDialog
        open={retiring}
        onOpenChange={setRetiring}
        title={`Retire ${data.title}?`}
        description="For a licence no longer needed (a site closed, a permit withdrawn). Say why. To record a renewal, use Record the renewal instead."
        confirmLabel="Retire"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            {
              method: "post",
              path: `/compliance/licences/${data.id}/deactivate`,
              body: { reason },
            },
            {
              onSuccess: () => {
                toast.success("Licence retired");
                setRetiring(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

// CMP-03: scales -------------------------------------------------------------------------------------

const scaleRoute = (id: string) => `/compliance/scales/${id}`;
const capacityText = (milli: number | null) =>
  milli === null ? "—" : `${formatQty(milliQty(milli))} kg`;

const scaleColumns: ColumnDef<ScaleDto>[] = [
  {
    id: "serialNo",
    header: "Scale",
    cell: ({ row }) => (
      <Link href={scaleRoute(row.original.id)} className="flex min-w-32 flex-col hover:underline">
        <span className="font-mono font-medium">{row.original.serialNo}</span>
        <span className="text-xs text-muted-foreground">
          {[row.original.make, row.original.model].filter(Boolean).join(" ") || "—"}
        </span>
      </Link>
    ),
    meta: { label: "Scale", sortField: "serialNo", csv: (row) => row.serialNo },
  },
  {
    id: "branch",
    header: "Site",
    cell: ({ row }) =>
      `${row.original.branch.code}${row.original.location ? ` · ${row.original.location}` : ""}`,
    meta: { label: "Site", csv: (row) => row.branch.code },
  },
  {
    id: "capacity",
    header: "Up to",
    cell: ({ row }) => capacityText(row.original.capacityMilli),
    meta: { label: "Up to", lowPriority: true, csv: (row) => capacityText(row.capacityMilli) },
  },
  {
    id: "expiresOn",
    header: "Verification",
    cell: ({ row }) => expiryText(row.original.expiresOn, row.original.daysToExpiry, formatDate),
    meta: { label: "Verification", sortField: "expiresOn", csv: (row) => row.expiresOn },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) =>
      row.original.isActive ? (
        <ExpiryBadge state={row.original.state} />
      ) : (
        <Badge tone="neutral">Retired</Badge>
      ),
    meta: { label: "State", csv: (row) => EXPIRY_STATE[row.state].label },
  },
];

/** CMP-03: every weighing scale, with its BSTI verification and when it lapses. */
export function ScalesList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<ScaleDto>({
    screen: "compliance.scales",
    path: "/compliance/scales",
    queryKey: (query) => complianceKeys.list("scales", query),
    sort: "expiresOn",
    filters: { state: "", branchId: "", active: "true" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Weighing scales"
        description="Each scale that weighs goods for sale must carry a current BSTI weights-and-measures verification. A renewal task opens before it lapses."
        actions={
          can("compliance.manage")
            ? [
                {
                  label: "Add a scale",
                  icon: Weight,
                  onSelect: () => router.push("/compliance/scales/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={scaleColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(scaleRoute(row.id))}
        caption="Weighing scales"
        exportName="scales"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "state",
                label: "State",
                value: state.filters.state ?? "",
                options: [
                  { value: "", label: "Any state" },
                  ...EXPIRY_STATES.filter((value) => value !== "no_expiry").map((value) => ({
                    value,
                    label: EXPIRY_STATE[value].label,
                  })),
                ],
                onChange: (value) => update({ state: value }),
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
                  { value: "false", label: "Retired" },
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
              <span className="font-mono font-medium">{row.serialNo}</span>
              {row.isActive ? (
                <ExpiryBadge state={row.state} />
              ) : (
                <Badge tone="neutral">Retired</Badge>
              )}
            </div>
            <span className="text-sm">
              {row.branch.code}
              {row.location ? ` · ${row.location}` : ""}
            </span>
            <span className="text-sm text-muted-foreground">
              {expiryText(row.expiresOn, row.daysToExpiry, formatDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Weight}
            title={screen.filtered ? "No scales match" : "No scales recorded"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add each counter, produce and receiving scale with its verification."
            }
          />
        }
      />
    </>
  );
}

/** CMP-03: add a scale with its current verification. */
export function ScaleNew() {
  const router = useRouter();
  const mutation = useComplianceMutation<ScaleDto>();
  const branches = useAllBranches("active");
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState("");
  const [serial, setSerial] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [capacity, setCapacity] = useState<MilliQty | null>(null);
  const [location, setLocation] = useState("");
  const [verificationNo, setVerificationNo] = useState("");
  const [verifiedOn, setVerifiedOn] = useState(businessDateOf(new Date()));
  const [expiresOn, setExpiresOn] = useState("");
  const [files, setFiles] = useState<FileDto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clear = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  return (
    <>
      <PageHeader
        title="Add a scale"
        breadcrumbs={[{ label: "Scales", href: "/compliance/scales" }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(branchId || serial)}
        pending={mutation.isPending}
        submitLabel="Add scale"
        onCancel={() => router.push("/compliance/scales")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!branchId) problems.branchId = "Choose the site";
          if (!serial.trim()) problems.serialNo = "Enter the serial number";
          if (!verificationNo.trim()) problems.verificationNo = "Enter the certificate number";
          if (!expiresOn) problems.expiresOn = "Enter when the verification lapses";
          else if (expiresOn <= verifiedOn) problems.expiresOn = "Lapses before it was verified";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              method: "post",
              path: "/compliance/scales",
              body: {
                id,
                branchId,
                serialNo: serial.trim(),
                make: make.trim() || null,
                model: model.trim() || null,
                capacityMilli: capacity,
                location: location.trim() || null,
                verificationNo: verificationNo.trim(),
                verifiedOn,
                expiresOn,
                fileIds: files.map((file) => file.id),
                note: null,
              },
            },
            {
              onSuccess: (created) => {
                toast.success(`Scale ${created.serialNo} added`);
                router.push(scaleRoute(created.id));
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
        <FormSection title="The scale">
          <Field id="scale-branch" label="Site" required error={errors.branchId || undefined}>
            <SelectControl
              id="scale-branch"
              value={branchId}
              onChange={(value) => {
                setBranchId(value);
                clear("branchId");
              }}
              placeholder={branches.isPending ? "Loading…" : "Choose"}
              invalid={Boolean(errors.branchId)}
              describedById={errors.branchId ? "scale-branch-error" : undefined}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          <Field
            id="scale-serial"
            label="Serial number"
            required
            error={errors.serialNo || undefined}
          >
            <Input
              {...describedBy("scale-serial", errors.serialNo || undefined)}
              value={serial}
              maxLength={60}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => {
                setSerial(event.target.value);
                clear("serialNo");
              }}
            />
          </Field>
          <Field id="scale-make" label="Make">
            <Input
              id="scale-make"
              value={make}
              maxLength={80}
              onChange={(event) => setMake(event.target.value)}
            />
          </Field>
          <Field id="scale-model" label="Model">
            <Input
              id="scale-model"
              value={model}
              maxLength={80}
              onChange={(event) => setModel(event.target.value)}
            />
          </Field>
          <Field id="scale-capacity" label="Weighs up to (kg)">
            <QtyInput
              id="scale-capacity"
              value={capacity}
              onChange={setCapacity}
              unit="kg"
              allowsFraction
            />
          </Field>
          <Field id="scale-location" label="Where it stands" hint="E.g. Produce counter">
            <Input
              id="scale-location"
              value={location}
              maxLength={120}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
        </FormSection>
        <FormSection title="Current verification">
          <Field
            id="scale-verification"
            label="Certificate number"
            required
            error={errors.verificationNo || undefined}
          >
            <Input
              {...describedBy("scale-verification", errors.verificationNo || undefined)}
              value={verificationNo}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => {
                setVerificationNo(event.target.value);
                clear("verificationNo");
              }}
            />
          </Field>
          <Field id="scale-verified" label="Verified on" required>
            <Input
              id="scale-verified"
              type="date"
              value={verifiedOn}
              onChange={(event) => setVerifiedOn(event.target.value)}
            />
          </Field>
          <Field
            id="scale-expires"
            label="Lapses on"
            required
            error={errors.expiresOn || undefined}
          >
            <Input
              {...describedBy("scale-expires", errors.expiresOn || undefined)}
              type="date"
              value={expiresOn}
              min={verifiedOn}
              onChange={(event) => {
                setExpiresOn(event.target.value);
                clear("expiresOn");
              }}
            />
          </Field>
          <ScansField files={files} onChange={setFiles} />
        </FormSection>
      </FormLayout>
    </>
  );
}

/** CMP-03: one scale — its verification history; record a new verification or retire it. */
export function ScalePage({ id }: { id: string }) {
  const { can } = useSession();
  const [dialog, setDialog] = useState<"verify" | "retire" | null>(null);
  const mutation = useComplianceMutation();
  const item = useQuery({
    queryKey: complianceKeys.one("scales", id),
    queryFn: () => api.get<ScaleDto>(`/compliance/scales/${id}`),
  });
  const crumbs = [{ label: "Scales", href: "/compliance/scales" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Scale" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const manage = can("compliance.manage") && data.isActive;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.serialNo}</span>}
        breadcrumbs={[...crumbs, { label: data.serialNo }]}
        status={
          data.isActive ? <ExpiryBadge state={data.state} /> : <Badge tone="neutral">Retired</Badge>
        }
        facts={[
          { label: "Site", value: `${data.branch.code} · ${data.branch.name}` },
          { label: "Where", value: data.location ?? "—" },
          {
            label: "Make and model",
            value: [data.make, data.model].filter(Boolean).join(" ") || "—",
          },
          { label: "Weighs up to", value: capacityText(data.capacityMilli) },
          {
            label: "Verification",
            value: expiryText(data.expiresOn, data.daysToExpiry, formatDate),
          },
        ]}
        primaryAction={
          manage ? (
            <Button onClick={() => setDialog("verify")}>
              <Scale aria-hidden />
              Record a verification
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                {
                  label: "Retire this scale",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setDialog("retire"),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "verifications",
            label: "Verifications",
            content: (
              <ol className="flex max-w-2xl flex-col gap-2" aria-label="Verifications">
                {data.verifications.map((entry) => (
                  <li
                    key={`${entry.verificationNo}-${entry.recordedAt}`}
                    className="flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm"
                  >
                    <span className="font-medium">Certificate {entry.verificationNo}</span>
                    <span className="text-muted-foreground">
                      Verified {formatDate(entry.verifiedOn)} · lapses {formatDate(entry.expiresOn)}
                    </span>
                    <FileLinks fileIds={entry.fileIds} />
                  </li>
                ))}
              </ol>
            ),
          },
        ]}
        timeline={{ entityType: "scale", entityId: data.id }}
      />
      <Dialog
        open={dialog === "verify"}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
      >
        <DialogContent>
          {dialog === "verify" ? <VerifyForm scale={data} onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "retire"}
        onOpenChange={(open) => (open ? undefined : setDialog(null))}
        title={`Retire scale ${data.serialNo}?`}
        description="When it is taken out of use or replaced. Say why."
        confirmLabel="Retire"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/compliance/scales/${data.id}/deactivate`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Scale retired");
                setDialog(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function VerifyForm({ scale, onDone }: { scale: ScaleDto; onDone: () => void }) {
  const mutation = useComplianceMutation<ScaleDto>();
  const [verificationNo, setVerificationNo] = useState("");
  const [verifiedOn, setVerifiedOn] = useState(businessDateOf(new Date()));
  const [expiresOn, setExpiresOn] = useState("");
  const [files, setFiles] = useState<FileDto[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!verificationNo.trim()) return setProblem("Enter the certificate number");
        if (!expiresOn || expiresOn <= verifiedOn)
          return setProblem("Enter when it lapses, after the verification day");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/compliance/scales/${scale.id}/verify`,
            body: {
              verificationNo: verificationNo.trim(),
              verifiedOn,
              expiresOn,
              fileIds: files.map((file) => file.id),
            },
          },
          {
            onSuccess: () => {
              toast.success("Verification recorded");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record a verification</DialogTitle>
        <DialogDescription>
          The new BSTI certificate for scale {scale.serialNo}. Its renewal task closes.
        </DialogDescription>
      </DialogHeader>
      <Field id="verify-no" label="Certificate number" required>
        <Input
          id="verify-no"
          value={verificationNo}
          maxLength={60}
          onChange={(event) => setVerificationNo(event.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="verify-on" label="Verified on" required>
          <Input
            id="verify-on"
            type="date"
            value={verifiedOn}
            onChange={(event) => setVerifiedOn(event.target.value)}
          />
        </Field>
        <Field id="verify-expires" label="Lapses on" required>
          <Input
            id="verify-expires"
            type="date"
            value={expiresOn}
            min={verifiedOn}
            onChange={(event) => setExpiresOn(event.target.value)}
          />
        </Field>
      </div>
      <ScansField files={files} onChange={setFiles} />
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record
        </Button>
      </DialogFooter>
    </form>
  );
}
