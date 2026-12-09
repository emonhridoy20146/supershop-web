"use client";

import {
  businessDateOf,
  LICENCE_KIND_LABELS,
  LICENCE_KINDS,
  uuidv7,
  type FileDto,
  type LicenceDto,
  type LicenceKind,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useLegalEntities } from "@/features/settings/legal-entity-api";
import { api, ApiError } from "@/lib/api";
import { complianceKeys, licenceRoute, ScansField, useComplianceMutation } from "./registers-parts";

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
