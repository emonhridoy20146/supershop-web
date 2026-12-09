"use client";

import {
  DATA_SUBJECT_KIND_LABELS,
  DATA_SUBJECT_KINDS,
  LAWFUL_BASES,
  LAWFUL_BASIS_LABELS,
  PERSONAL_DATA_CLASS_LABELS,
  PERSONAL_DATA_CLASSES,
  PROCESSING_NAME_MAX,
  PROCESSING_RECIPIENTS_MAX,
  PROCESSING_REGISTER_KEEP_YEARS,
  PROCESSING_TEXT_MAX,
  uuidv7,
  type DataSubjectKind,
  type LawfulBasis,
  type PersonalDataClass,
  type ProcessingActivityDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Archive, BookOpenCheck, Pencil, Plus } from "lucide-react";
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
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { SubjectPicker, type SubjectRef } from "@/features/legal-holds/subject-picker";
import { errorMessage } from "@/features/settings/common";
import { CheckboxList, SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { formErrorsOf, isStaleEdit, NoteStepForm, TextBlock, usePrivacyMutation } from "./common";
import { activityRoute, keepUntilText, linesOf, privacyKeys, REGISTER_PATH } from "./model";

interface ActivityWithVersions {
  readonly activity: ProcessingActivityDto;
  readonly versions: readonly ProcessingActivityDto[];
}

const subjectsText = (subjects: readonly DataSubjectKind[]): string =>
  subjects.map((value) => DATA_SUBJECT_KIND_LABELS[value]).join(", ");

const classesText = (classes: readonly PersonalDataClass[]): string =>
  classes.map((value) => PERSONAL_DATA_CLASS_LABELS[value].split(" (")[0]).join(", ");

function ActivityStatusBadge({ activity }: { activity: ProcessingActivityDto }) {
  return activity.status === "current" ? (
    <Badge tone="success">Current</Badge>
  ) : (
    <Badge tone="neutral">Retired</Badge>
  );
}

const columns: ColumnDef<ProcessingActivityDto>[] = [
  {
    id: "name",
    header: "Activity",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Activity", sortField: "name", csv: (row) => row.name },
  },
  {
    id: "lawfulBasis",
    header: "Lawful basis",
    cell: ({ row }) => LAWFUL_BASIS_LABELS[row.original.lawfulBasis],
    meta: { label: "Lawful basis", csv: (row) => LAWFUL_BASIS_LABELS[row.lawfulBasis] },
  },
  {
    id: "subjects",
    header: "Whose data",
    cell: ({ row }) => <span className="text-sm">{subjectsText(row.original.subjects)}</span>,
    meta: { label: "Whose data", lowPriority: true, csv: (row) => subjectsText(row.subjects) },
  },
  {
    id: "dataClasses",
    header: "Data",
    cell: ({ row }) => <span className="text-sm">{classesText(row.original.dataClasses)}</span>,
    meta: { label: "Data", lowPriority: true, csv: (row) => classesText(row.dataClasses) },
  },
  {
    id: "owner",
    header: "Owner",
    cell: ({ row }) => row.original.owner.name,
    meta: { label: "Owner", lowPriority: true, csv: (row) => row.owner.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ActivityStatusBadge activity={row.original} />,
    meta: { label: "Status", csv: (row) => (row.status === "current" ? "Current" : "Retired") },
  },
  {
    id: "recordedAt",
    header: "Last changed",
    cell: ({ row }) => (
      <span className="text-sm">
        {formatDate(row.original.recordedAt)} · version {row.original.version}
      </span>
    ),
    meta: {
      label: "Last changed",
      sortField: "recordedAt",
      lowPriority: true,
      csv: (row) => `${formatDateTime(row.recordedAt)} · version ${row.version}`,
    },
  },
];

/** CUS-14: what the business does with personal data, why, and who receives it. */
export function ProcessingRegister() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<ProcessingActivityDto>({
    screen: "privacy.register",
    path: "/privacy/activities",
    queryKey: privacyKeys.activities,
    sort: "name",
    filters: { status: "current", subject: "", dataClass: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Processing register"
        description={`Each way the business uses personal data: why, on what lawful basis, whose and which data, who receives it and how long it is kept. Every change is kept as a version, and a retired activity stays in the register at least ${PROCESSING_REGISTER_KEEP_YEARS} years.`}
        actions={
          can("privacy.manage")
            ? [
                {
                  label: "Add an activity",
                  icon: Plus,
                  onSelect: () => router.push(`${REGISTER_PATH}/new`),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.activityId}
        onOpen={(row) => router.push(activityRoute(row.activityId))}
        caption="Processing register"
        exportName="processing-register"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "current",
                options: [
                  { value: "current", label: "Current" },
                  { value: "retired", label: "Retired" },
                  { value: "all", label: "Current or retired" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "subject",
                label: "Whose data",
                value: state.filters.subject ?? "",
                options: [
                  { value: "", label: "Anyone's" },
                  ...DATA_SUBJECT_KINDS.map((value) => ({
                    value,
                    label: DATA_SUBJECT_KIND_LABELS[value],
                  })),
                ],
                onChange: (subject) => update({ subject }),
              },
              {
                key: "dataClass",
                label: "Data",
                value: state.filters.dataClass ?? "",
                options: [
                  { value: "", label: "Any data" },
                  ...PERSONAL_DATA_CLASSES.map((value) => ({
                    value,
                    label: PERSONAL_DATA_CLASS_LABELS[value].split(" (")[0] ?? value,
                  })),
                ],
                onChange: (dataClass) => update({ dataClass }),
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
              <span className="font-medium break-words">{row.name}</span>
              <ActivityStatusBadge activity={row} />
            </div>
            <span className="text-sm">{LAWFUL_BASIS_LABELS[row.lawfulBasis]}</span>
            <span className="text-sm text-muted-foreground">{subjectsText(row.subjects)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={BookOpenCheck}
            title={screen.filtered ? "No activities match" : "The register is empty"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Add each use of personal data: sales and receipts, loyalty, delivery, credit, payroll, CCTV."
            }
          />
        }
      />
    </>
  );
}

interface ActivityFields {
  name: string;
  purpose: string;
  lawfulBasis: LawfulBasis | "";
  subjects: DataSubjectKind[];
  dataClasses: PersonalDataClass[];
  recipients: string;
  transfersAbroad: string;
  retention: string;
  securityMeasures: string;
  owner: SubjectRef | null;
  changeNote: string;
}

const fieldsOf = (activity: ProcessingActivityDto | null, owner: SubjectRef): ActivityFields => ({
  name: activity?.name ?? "",
  purpose: activity?.purpose ?? "",
  lawfulBasis: activity?.lawfulBasis ?? "",
  subjects: [...(activity?.subjects ?? [])],
  dataClasses: [...(activity?.dataClasses ?? [])],
  recipients: (activity?.recipients ?? []).join("\n"),
  transfersAbroad: activity?.transfersAbroad ?? "",
  retention: activity?.retention ?? "",
  securityMeasures: activity?.securityMeasures ?? "",
  owner: activity ? { id: activity.owner.id, label: activity.owner.name } : owner,
  changeNote: "",
});

/** The register's text fields with their labels and hints, in form order. */
const TEXT_FIELDS: readonly {
  key: "purpose" | "retention" | "securityMeasures" | "transfersAbroad";
  label: string;
  hint: string;
  required: boolean;
}[] = [
  {
    key: "purpose",
    label: "Purpose",
    hint: "Why the data is used, in plain words.",
    required: true,
  },
  {
    key: "retention",
    label: "How long it is kept",
    hint: "For example: 12 years for VAT invoices, 24 months for messages.",
    required: true,
  },
  {
    key: "securityMeasures",
    label: "How it is protected",
    hint: "Access by permission, encryption, backups, staff training.",
    required: true,
  },
  {
    key: "transfersAbroad",
    label: "Sent outside Bangladesh",
    hint: "Where and the safeguard; empty when it stays in Bangladesh.",
    required: false,
  },
];

/** CUS-14: a new activity, or a new version of one (`existing`). */
export function ActivityForm({ existing }: { existing: ProcessingActivityDto | null }) {
  const router = useRouter();
  const { me } = useSession();
  const mutation = usePrivacyMutation<ProcessingActivityDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ActivityFields>(() =>
    fieldsOf(existing, { id: me.user.id, label: me.user.name }),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stale, setStale] = useState(false);
  const set = <K extends keyof ActivityFields>(key: K, value: ActivityFields[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  };
  const back = existing ? activityRoute(existing.activityId) : REGISTER_PATH;
  return (
    <>
      <PageHeader
        title={existing ? `Change ${existing.name}` : "Add a processing activity"}
        breadcrumbs={[
          { label: "Processing register", href: REGISTER_PATH },
          ...(existing ? [{ label: existing.name, href: back }] : []),
          { label: existing ? "Change" : "New" },
        ]}
      />
      {stale ? (
        <Alert tone="warning" title="Someone changed this activity meanwhile" className="mb-4">
          Open it again to see their version, then make your change on top of it.
        </Alert>
      ) : null}
      <FormLayout
        dirty={existing ? true : Boolean(form.name || form.purpose)}
        pending={mutation.isPending}
        submitLabel={existing ? "Save new version" : "Add activity"}
        onCancel={() => router.push(back)}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const recipients = linesOf(form.recipients);
          const problems: Record<string, string> = {};
          if (!form.name.trim()) problems.name = "Name the activity";
          if (!form.purpose.trim()) problems.purpose = "Write why the data is used";
          if (!form.lawfulBasis) problems.lawfulBasis = "Choose the lawful basis";
          if (form.subjects.length === 0) problems.subjects = "Tick whose data it is";
          if (form.dataClasses.length === 0) problems.dataClasses = "Tick the kinds of data";
          if (recipients.length > PROCESSING_RECIPIENTS_MAX)
            problems.recipients = `At most ${PROCESSING_RECIPIENTS_MAX} recipients`;
          if (!form.retention.trim()) problems.retention = "Write how long it is kept";
          if (!form.securityMeasures.trim())
            problems.securityMeasures = "Write how the data is protected";
          if (!form.owner) problems.ownerId = "Choose who answers for it";
          if (existing && !form.changeNote.trim())
            problems.changeNote = "Write what changed and why";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          const fields = {
            name: form.name.trim(),
            purpose: form.purpose.trim(),
            lawfulBasis: form.lawfulBasis,
            subjects: form.subjects,
            dataClasses: form.dataClasses,
            recipients,
            transfersAbroad: form.transfersAbroad.trim() || null,
            retention: form.retention.trim(),
            securityMeasures: form.securityMeasures.trim(),
            ownerId: form.owner?.id,
          };
          mutation.mutate(
            existing
              ? {
                  path: `/privacy/activities/${existing.activityId}/revisions`,
                  body: {
                    version: existing.version,
                    changeNote: form.changeNote.trim(),
                    ...fields,
                  },
                }
              : { path: "/privacy/activities", body: { id, ...fields } },
            {
              onSuccess: (saved) => {
                toast.success(existing ? `Version ${saved.version} saved` : "Activity added");
                router.push(activityRoute(saved.activityId));
              },
              onError: (failure) => {
                if (isStaleEdit(failure)) return setStale(true);
                setErrors(formErrorsOf(failure));
              },
            },
          );
        }}
      >
        <FormSection title="The activity">
          <Field
            id="activity-name"
            label="Name"
            required
            error={errors.name || undefined}
            className="md:col-span-2"
          >
            <Input
              {...describedBy("activity-name", errors.name || undefined)}
              value={form.name}
              maxLength={PROCESSING_NAME_MAX}
              autoComplete="off"
              placeholder="Loyalty points and member offers"
              onChange={(event) => set("name", event.target.value)}
            />
          </Field>
          <Field
            id="activity-basis"
            label="Lawful basis"
            required
            error={errors.lawfulBasis || undefined}
          >
            <SelectControl
              id="activity-basis"
              value={form.lawfulBasis}
              onChange={(value) => set("lawfulBasis", value as LawfulBasis)}
              placeholder="Choose"
              invalid={Boolean(errors.lawfulBasis)}
              describedById={errors.lawfulBasis ? "activity-basis-error" : undefined}
              options={LAWFUL_BASES.map((value) => ({ value, label: LAWFUL_BASIS_LABELS[value] }))}
            />
          </Field>
          <Field
            id="activity-owner"
            label="Answers for it"
            hint="The person who keeps this entry right."
            required
            error={errors.ownerId || undefined}
          >
            <SubjectPicker
              id="activity-owner"
              kind="user"
              value={form.owner}
              onChange={(value) => set("owner", value)}
              invalid={Boolean(errors.ownerId)}
            />
          </Field>
          <div className="md:col-span-2">
            <CheckboxList
              id="activity-subjects"
              legend="Whose data"
              columns
              options={DATA_SUBJECT_KINDS.map((value) => ({
                value,
                label: DATA_SUBJECT_KIND_LABELS[value],
              }))}
              value={form.subjects}
              onChange={(next) => set("subjects", next as DataSubjectKind[])}
              error={errors.subjects || undefined}
            />
          </div>
          <div className="md:col-span-2">
            <CheckboxList
              id="activity-classes"
              legend="Kinds of data"
              columns
              options={PERSONAL_DATA_CLASSES.map((value) => ({
                value,
                label: PERSONAL_DATA_CLASS_LABELS[value],
              }))}
              value={form.dataClasses}
              onChange={(next) => set("dataClasses", next as PersonalDataClass[])}
              error={errors.dataClasses || undefined}
            />
          </div>
        </FormSection>
        <FormSection title="Use, sharing and keeping">
          {TEXT_FIELDS.map((field) => (
            <Field
              key={field.key}
              id={`activity-${field.key}`}
              label={field.label}
              hint={field.hint}
              required={field.required}
              error={errors[field.key] || undefined}
              className="md:col-span-2"
            >
              <Textarea
                {...describedBy(`activity-${field.key}`, errors[field.key] || undefined)}
                value={form[field.key]}
                maxLength={PROCESSING_TEXT_MAX}
                rows={3}
                onChange={(event) => set(field.key, event.target.value)}
              />
            </Field>
          ))}
          <Field
            id="activity-recipients"
            label="Who receives it"
            hint="One per line: SMS gateway, courier companies, the NBR, the bank."
            error={errors.recipients || undefined}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("activity-recipients", errors.recipients || undefined)}
              value={form.recipients}
              rows={4}
              onChange={(event) => set("recipients", event.target.value)}
            />
          </Field>
        </FormSection>
        {existing ? (
          <FormSection title="This change">
            <Field
              id="activity-change"
              label="What changed and why"
              required
              error={errors.changeNote || undefined}
              className="md:col-span-2"
            >
              <Textarea
                {...describedBy("activity-change", errors.changeNote || undefined)}
                value={form.changeNote}
                maxLength={PROCESSING_TEXT_MAX}
                rows={3}
                onChange={(event) => set("changeNote", event.target.value)}
              />
            </Field>
          </FormSection>
        ) : null}
      </FormLayout>
    </>
  );
}

function useActivity(id: string) {
  return useQuery({
    queryKey: privacyKeys.activity(id),
    queryFn: () => api.get<ActivityWithVersions>(`/privacy/activities/${id}`),
  });
}

/** The edit route: the activity's latest version in the form. */
export function ActivityEdit({ id }: { id: string }) {
  const item = useActivity(id);
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader
          title="Change activity"
          breadcrumbs={[{ label: "Processing register", href: REGISTER_PATH }]}
        />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  if (item.data.activity.status === "retired")
    return (
      <>
        <PageHeader
          title={item.data.activity.name}
          breadcrumbs={[{ label: "Processing register", href: REGISTER_PATH }]}
        />
        <Alert tone="info" title="This activity is retired">
          A retired activity is kept as it was. Add a new activity instead.
        </Alert>
      </>
    );
  return <ActivityForm key={item.data.activity.version} existing={item.data.activity} />;
}

/** CUS-14: one activity, its every version, and retiring it. */
export function ActivityPage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const [retiring, setRetiring] = useState(false);
  const item = useActivity(id);
  const crumbs = [{ label: "Processing register", href: REGISTER_PATH }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Processing activity" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const { activity, versions } = item.data;
  const editable = can("privacy.manage") && activity.status === "current";
  const keep = keepUntilText(activity);
  return (
    <>
      <DocumentPage
        title={activity.name}
        breadcrumbs={[...crumbs, { label: activity.name }]}
        status={<ActivityStatusBadge activity={activity} />}
        facts={[
          { label: "Lawful basis", value: LAWFUL_BASIS_LABELS[activity.lawfulBasis] },
          { label: "Whose data", value: subjectsText(activity.subjects) },
          { label: "Data", value: classesText(activity.dataClasses) },
          { label: "Answers for it", value: activity.owner.name },
          {
            label: "Version",
            value: `${activity.version} · ${formatDateTime(activity.recordedAt)} · ${activity.recordedBy.name}`,
          },
        ]}
        primaryAction={
          editable ? (
            <Button
              variant="outline"
              onClick={() => router.push(`${activityRoute(activity.activityId)}/edit`)}
            >
              <Pencil aria-hidden />
              Change
            </Button>
          ) : undefined
        }
        actions={
          editable
            ? [
                {
                  label: "Retire",
                  icon: Archive,
                  destructive: true,
                  onSelect: () => setRetiring(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "activity",
            label: "Activity",
            content: (
              <div className="flex max-w-3xl flex-col gap-4">
                {keep ? (
                  <Alert tone="info" title="Retired">
                    {activity.retiredReason} {keep}.
                  </Alert>
                ) : null}
                <TextBlock id="activity-purpose-title" title="Purpose" text={activity.purpose} />
                <section
                  aria-labelledby="activity-recipients-title"
                  className="flex flex-col gap-1"
                >
                  <h2 id="activity-recipients-title" className="font-semibold">
                    Who receives it
                  </h2>
                  {activity.recipients.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No one outside the business.</p>
                  ) : (
                    <ul className="list-disc pl-5 text-sm">
                      {activity.recipients.map((recipient) => (
                        <li key={recipient}>{recipient}</li>
                      ))}
                    </ul>
                  )}
                </section>
                <TextBlock
                  id="activity-abroad-title"
                  title="Sent outside Bangladesh"
                  text={activity.transfersAbroad ?? "No: the data stays in Bangladesh."}
                />
                <TextBlock
                  id="activity-retention-title"
                  title="How long it is kept"
                  text={activity.retention}
                />
                <TextBlock
                  id="activity-security-title"
                  title="How it is protected"
                  text={activity.securityMeasures}
                />
              </div>
            ),
          },
          {
            value: "versions",
            label: `Versions (${versions.length})`,
            content: (
              <ol className="flex max-w-3xl flex-col gap-2">
                {versions.map((version) => (
                  <li key={version.version} className="flex flex-col gap-1 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        Version {version.version}: {version.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(version.recordedAt)} · {version.recordedBy.name}
                      </span>
                    </div>
                    <p className="text-sm break-words whitespace-pre-line">
                      {version.retiredReason
                        ? `Retired: ${version.retiredReason}`
                        : (version.changeNote ?? "First version.")}
                    </p>
                  </li>
                ))}
              </ol>
            ),
          },
        ]}
        timeline={{ entityType: "processing_activity", entityId: activity.activityId }}
      />
      <Dialog open={retiring} onOpenChange={setRetiring}>
        <DialogContent>
          {retiring ? <RetireForm activity={activity} onDone={() => setRetiring(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RetireForm({ activity, onDone }: { activity: ProcessingActivityDto; onDone: () => void }) {
  const mutation = usePrivacyMutation<ProcessingActivityDto>();
  return (
    <NoteStepForm
      title="Retire the activity"
      description={`${activity.name} stops being current. It stays in the register, with every version, for at least ${PROCESSING_REGISTER_KEEP_YEARS} years.`}
      label="Why it is retired"
      submitLabel="Retire activity"
      emptyMessage="Write why the activity is retired"
      maxLength={PROCESSING_TEXT_MAX}
      destructive
      pending={mutation.isPending}
      onCancel={onDone}
      onSubmit={(reason, fail) =>
        mutation.mutate(
          {
            path: `/privacy/activities/${activity.activityId}/retire`,
            body: { version: activity.version, reason },
          },
          {
            onSuccess: () => {
              toast.success("Activity retired");
              onDone();
            },
            onError: (failure) =>
              fail(
                isStaleEdit(failure)
                  ? "Someone changed this activity meanwhile. Close this and look again."
                  : errorMessage(failure),
              ),
          },
        )
      }
    />
  );
}
