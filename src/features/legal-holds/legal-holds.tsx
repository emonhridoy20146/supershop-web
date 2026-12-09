"use client";

import {
  businessDateOf,
  LEGAL_HOLD_DOCUMENT_TYPE_LABELS,
  LEGAL_HOLD_DOCUMENT_TYPES,
  LEGAL_HOLD_REASON_MAX,
  LEGAL_HOLD_REFERENCE_MAX,
  LEGAL_HOLD_STATUS_LABELS,
  LEGAL_HOLD_SUBJECT_LABELS,
  LEGAL_HOLD_SUBJECTS,
  uuidv7,
  type LegalHoldDocumentType,
  type LegalHoldDto,
  type LegalHoldStatus,
  type LegalHoldSubject,
  type SettingDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ExternalLink, Lock, LockOpen } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import {
  LEGAL_HOLDS_PATH,
  legalHoldKeys,
  legalHoldRoute,
  parseHoldPrefill,
  periodText,
  releaseBlock,
  subjectRoute,
  subjectText,
} from "./model";
import { SubjectPicker, type PickedKind, type SubjectRef } from "./subject-picker";

const today = () => businessDateOf(new Date());
/** The rules change rarely; a minute old is fresh enough for the release button. */
const SETTINGS_STALE_MS = 60_000;

const STATUS_TONES: Readonly<Record<LegalHoldStatus, "warning" | "neutral">> = {
  active: "warning",
  released: "neutral",
};

function HoldStatusBadge({ status }: { status: LegalHoldStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{LEGAL_HOLD_STATUS_LABELS[status]}</Badge>;
}

/** Every legal-hold write refreshes the holds, the audit trail and the retention overview. */
function useHoldMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) =>
      api.post<LegalHoldDto>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [legalHoldKeys.all, ["audit"], queryKeys.systemHealth].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

const columns: ColumnDef<LegalHoldDto>[] = [
  {
    id: "subject",
    header: "Held",
    cell: ({ row }) => <span className="font-medium">{subjectText(row.original)}</span>,
    meta: { label: "Held", csv: (row) => subjectText(row) },
  },
  {
    id: "reference",
    header: "Reference",
    cell: ({ row }) => <span className="font-mono text-sm">{row.original.reference}</span>,
    meta: { label: "Reference", csv: (row) => row.reference },
  },
  {
    id: "periodFrom",
    header: "Period",
    cell: ({ row }) => periodText(row.original.periodFrom, row.original.periodTo),
    meta: {
      label: "Period",
      sortField: "periodFrom",
      csv: (row) => periodText(row.periodFrom, row.periodTo),
    },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) =>
      row.original.branch
        ? `${row.original.branch.code} · ${row.original.branch.name}`
        : "Every branch",
    meta: {
      label: "Branch",
      lowPriority: true,
      csv: (row) => (row.branch ? `${row.branch.code} · ${row.branch.name}` : "Every branch"),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <HoldStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => LEGAL_HOLD_STATUS_LABELS[row.status] },
  },
  {
    id: "placedAt",
    header: "Placed",
    cell: ({ row }) => (
      <span className="text-sm">
        {formatDate(row.original.placedAt)} · {row.original.placedBy.name}
      </span>
    ),
    meta: {
      label: "Placed",
      sortField: "placedAt",
      lowPriority: true,
      csv: (row) => `${formatDateTime(row.placedAt)} · ${row.placedBy.name}`,
    },
  },
];

/** VAT-21: holds that keep records from deletion and archiving while a case or audit runs. */
export function LegalHoldsList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<LegalHoldDto>({
    screen: "compliance.legal-holds",
    path: "/legal-holds",
    queryKey: legalHoldKeys.list,
    sort: "-placedAt",
    filters: { status: "active", subjectType: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Legal holds"
        description="While a court case, an NBR audit or an inquiry runs, a hold keeps the records it names: the nightly clean-up does not delete or blank them, archiving keeps their months on the main storage, and erasure requests are refused."
        actions={
          can("legal_hold.manage")
            ? [
                {
                  label: "Place a legal hold",
                  icon: Lock,
                  onSelect: () => router.push(`${LEGAL_HOLDS_PATH}/new`),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(legalHoldRoute(row.id))}
        caption="Legal holds"
        exportName="legal-holds"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: [
                  { value: "active", label: "Active" },
                  { value: "released", label: "Released" },
                  { value: "all", label: "Active or released" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "subjectType",
                label: "Held",
                value: state.filters.subjectType ?? "",
                options: [
                  { value: "", label: "Anything held" },
                  ...LEGAL_HOLD_SUBJECTS.map((value) => ({
                    value,
                    label: LEGAL_HOLD_SUBJECT_LABELS[value],
                  })),
                ],
                onChange: (subjectType) => update({ subjectType }),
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
              <span className="font-medium break-words">{subjectText(row)}</span>
              <HoldStatusBadge status={row.status} />
            </div>
            <span className="font-mono text-sm">{row.reference}</span>
            <span className="text-sm text-muted-foreground">
              {periodText(row.periodFrom, row.periodTo)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Lock}
            title={screen.filtered ? "No legal holds match" : "No active legal holds"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Place a hold when a court, NBR or an inquiry asks you to keep records."
            }
          />
        }
      />
    </>
  );
}

type FormSubject = LegalHoldSubject | "";

/** The picker that finds the record, for a subject other than the business or a branch. */
function pickedKind(
  subjectType: FormSubject,
  documentType: LegalHoldDocumentType | "",
): PickedKind | null {
  if (subjectType === "customer" || subjectType === "user" || subjectType === "supplier") {
    return subjectType;
  }
  if (subjectType === "document" && documentType) return documentType;
  return null;
}

/** VAT-21: place a hold on the business, a branch, a person or one document, for a period. */
export function LegalHoldNew() {
  const router = useRouter();
  const params = useSearchParams();
  const [prefill] = useState(() => parseHoldPrefill(params));
  const mutation = useHoldMutation();
  const branches = useAllBranches("all");
  const [id] = useState(uuidv7);
  const [subjectType, setSubjectType] = useState<FormSubject>(prefill?.subjectType ?? "");
  const [documentType, setDocumentType] = useState<LegalHoldDocumentType | "">(
    prefill?.documentType ?? "",
  );
  const [subject, setSubject] = useState<SubjectRef | null>(prefill?.subject ?? null);
  const [branchId, setBranchId] = useState(
    prefill?.subjectType === "branch" ? prefill.subject.id : "",
  );
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clear = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  const kind = pickedKind(subjectType, documentType);
  const subjectId = subjectType === "branch" ? branchId || null : (subject?.id ?? null);
  return (
    <>
      <PageHeader
        title="Place a legal hold"
        breadcrumbs={[{ label: "Legal holds", href: LEGAL_HOLDS_PATH }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(subjectType || reference || reason)}
        pending={mutation.isPending}
        submitLabel="Place hold"
        onCancel={() => router.push(LEGAL_HOLDS_PATH)}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!subjectType) problems.subjectType = "Choose what to hold";
          if (subjectType === "document" && !documentType)
            problems.documentType = "Choose the kind of document";
          if (subjectType && subjectType !== "business" && !subjectId)
            problems.subjectId =
              subjectType === "branch" ? "Choose the branch" : "Find the record to hold";
          if (!periodFrom) problems.periodFrom = "Enter the first date to hold";
          if (periodTo && periodFrom && periodTo < periodFrom)
            problems.periodTo = "Ends before it starts";
          if (!reference.trim()) problems.reference = "Enter the case, notice or letter number";
          if (!reason.trim()) problems.reason = "Write why the records are held";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              path: "/legal-holds",
              body: {
                id,
                subjectType,
                subjectId: subjectType === "business" ? null : subjectId,
                documentType: subjectType === "document" ? documentType : null,
                periodFrom,
                periodTo: periodTo || null,
                reference: reference.trim(),
                reason: reason.trim(),
              },
            },
            {
              onSuccess: (created) => {
                toast.success("Legal hold placed");
                router.push(legalHoldRoute(created.id));
              },
              onError: (failure) => {
                // The first message for a field wins, as the API lists them.
                const fields: Record<string, string> =
                  failure instanceof ApiError
                    ? Object.fromEntries(
                        [...failure.fieldErrors]
                          .reverse()
                          .map((issue) => [issue.path, issue.message]),
                      )
                    : {};
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection
          title="What is held"
          description="A hold on a branch, a customer, a staff member or a supplier keeps every record about them dated in the period. A hold on the whole business keeps everything dated in it."
        >
          <Field id="hold-subject" label="Hold" required error={errors.subjectType || undefined}>
            <SelectControl
              id="hold-subject"
              value={subjectType}
              onChange={(value) => {
                setSubjectType(value as LegalHoldSubject);
                setSubject(null);
                setBranchId("");
                setDocumentType("");
                clear("subjectType");
                clear("subjectId");
              }}
              placeholder="Choose"
              invalid={Boolean(errors.subjectType)}
              describedById={errors.subjectType ? "hold-subject-error" : undefined}
              options={LEGAL_HOLD_SUBJECTS.map((value) => ({
                value,
                label: LEGAL_HOLD_SUBJECT_LABELS[value],
              }))}
            />
          </Field>
          {subjectType === "document" ? (
            <Field
              id="hold-document-type"
              label="Kind of document"
              required
              error={errors.documentType || undefined}
            >
              <SelectControl
                id="hold-document-type"
                value={documentType}
                onChange={(value) => {
                  setDocumentType(value as LegalHoldDocumentType);
                  setSubject(null);
                  clear("documentType");
                }}
                placeholder="Choose"
                invalid={Boolean(errors.documentType)}
                describedById={errors.documentType ? "hold-document-type-error" : undefined}
                options={LEGAL_HOLD_DOCUMENT_TYPES.map((value) => ({
                  value,
                  label: LEGAL_HOLD_DOCUMENT_TYPE_LABELS[value],
                }))}
              />
            </Field>
          ) : null}
          {subjectType === "branch" ? (
            <Field id="hold-branch" label="Branch" required error={errors.subjectId || undefined}>
              <SelectControl
                id="hold-branch"
                value={branchId}
                onChange={(value) => {
                  setBranchId(value);
                  clear("subjectId");
                }}
                placeholder={branches.isPending ? "Loading…" : "Choose"}
                invalid={Boolean(errors.subjectId)}
                describedById={errors.subjectId ? "hold-branch-error" : undefined}
                options={(branches.data ?? []).map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                }))}
              />
            </Field>
          ) : null}
          {kind ? (
            <Field
              id="hold-record"
              label={
                subjectType === "document" && documentType
                  ? LEGAL_HOLD_DOCUMENT_TYPE_LABELS[documentType]
                  : LEGAL_HOLD_SUBJECT_LABELS[subjectType || "business"]
              }
              required
              error={errors.subjectId || undefined}
            >
              <SubjectPicker
                key={kind}
                id="hold-record"
                kind={kind}
                value={subject}
                onChange={(value) => {
                  setSubject(value);
                  clear("subjectId");
                }}
                invalid={Boolean(errors.subjectId)}
              />
            </Field>
          ) : null}
          {subjectType === "business" ? (
            <Alert tone="warning" className="md:col-span-2" title="The whole business">
              Every record of the business dated in the period is kept. Only someone with access to
              every branch can place this hold.
            </Alert>
          ) : null}
        </FormSection>
        <FormSection
          title="Period"
          description="Records dated in the period are held. Leave the end empty to keep new records too, until the hold is released."
        >
          <Field id="hold-from" label="From" required error={errors.periodFrom || undefined}>
            <Input
              {...describedBy("hold-from", errors.periodFrom || undefined)}
              type="date"
              value={periodFrom}
              max={today()}
              onChange={(event) => {
                setPeriodFrom(event.target.value);
                clear("periodFrom");
              }}
            />
          </Field>
          <Field
            id="hold-to"
            label="To"
            hint="Empty: everything from the first date on"
            error={errors.periodTo || undefined}
          >
            <Input
              {...describedBy("hold-to", errors.periodTo || undefined)}
              type="date"
              value={periodTo}
              min={periodFrom || undefined}
              onChange={(event) => {
                setPeriodTo(event.target.value);
                clear("periodTo");
              }}
            />
          </Field>
        </FormSection>
        <FormSection title="Why">
          <Field
            id="hold-reference"
            label="Case, notice or letter number"
            required
            error={errors.reference || undefined}
          >
            <Input
              {...describedBy("hold-reference", errors.reference || undefined)}
              value={reference}
              maxLength={LEGAL_HOLD_REFERENCE_MAX}
              autoComplete="off"
              onChange={(event) => {
                setReference(event.target.value);
                clear("reference");
              }}
            />
          </Field>
          <Field
            id="hold-reason"
            label="Reason"
            required
            error={errors.reason || undefined}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("hold-reason", errors.reason || undefined)}
              value={reason}
              maxLength={LEGAL_HOLD_REASON_MAX}
              rows={4}
              onChange={(event) => {
                setReason(event.target.value);
                clear("reason");
              }}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** Whether a hold's placer may release it; null when the caller cannot read the rules. */
function useTwoPersonRelease(): boolean | null {
  const { can } = useSession();
  const settings = useQuery({
    queryKey: queryKeys.settings(),
    queryFn: () => api.get<SettingDto[]>("/settings"),
    enabled: can("settings.view"),
    staleTime: SETTINGS_STALE_MS,
  });
  const setting = settings.data?.find(
    (entry) => entry.key === "security.legalHoldTwoPersonRelease",
  );
  return typeof setting?.value === "boolean" ? setting.value : null;
}

/** VAT-21: one hold — what it keeps, why, who placed it, and its release. */
export function LegalHoldPage({ id }: { id: string }) {
  const { can, me } = useSession();
  const [releasing, setReleasing] = useState(false);
  const twoPerson = useTwoPersonRelease();
  const item = useQuery({
    queryKey: legalHoldKeys.one(id),
    queryFn: () => api.get<LegalHoldDto>(`/legal-holds/${id}`),
  });
  const crumbs = [{ label: "Legal holds", href: LEGAL_HOLDS_PATH }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Legal hold" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const block = releaseBlock(data, me.user.id, twoPerson);
  const canRelease = can("legal_hold.manage") && data.status === "active" && block === null;
  const recordHref = subjectRoute(data);
  return (
    <>
      <DocumentPage
        title={subjectText(data)}
        breadcrumbs={[...crumbs, { label: data.reference }]}
        status={<HoldStatusBadge status={data.status} />}
        facts={[
          { label: "Reference", value: <span className="font-mono">{data.reference}</span> },
          { label: "Period", value: periodText(data.periodFrom, data.periodTo) },
          {
            label: "Branch",
            value: data.branch ? `${data.branch.code} · ${data.branch.name}` : "Every branch",
          },
          { label: "Placed", value: `${formatDateTime(data.placedAt)} · ${data.placedBy.name}` },
          ...(data.releasedAt
            ? [
                {
                  label: "Released",
                  value: `${formatDateTime(data.releasedAt)} · ${data.releasedBy?.name ?? "—"}`,
                },
              ]
            : []),
        ]}
        primaryAction={
          canRelease ? (
            <Button variant="outline" onClick={() => setReleasing(true)}>
              <LockOpen aria-hidden />
              Release hold
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "hold",
            label: "Hold",
            content: (
              <div className="flex max-w-3xl flex-col gap-4">
                {block && can("legal_hold.manage") ? (
                  <Alert tone="info" title="Someone else releases it">
                    {block}
                  </Alert>
                ) : null}
                <section aria-labelledby="hold-reason-title" className="flex flex-col gap-1">
                  <h2 id="hold-reason-title" className="font-semibold">
                    Why the records are held
                  </h2>
                  <p className="text-sm break-words whitespace-pre-line">{data.reason}</p>
                </section>
                {data.releaseReason ? (
                  <section aria-labelledby="hold-release-title" className="flex flex-col gap-1">
                    <h2 id="hold-release-title" className="font-semibold">
                      Why it was released
                    </h2>
                    <p className="text-sm break-words whitespace-pre-line">{data.releaseReason}</p>
                  </section>
                ) : null}
                <section aria-labelledby="hold-effect-title" className="flex flex-col gap-1">
                  <h2 id="hold-effect-title" className="font-semibold">
                    {data.status === "active" ? "What it stops" : "What it stopped"}
                  </h2>
                  <ul className="list-disc pl-5 text-sm">
                    <li>The nightly clean-up does not delete or blank the records it covers.</li>
                    <li>Archiving keeps every month the period touches on the main storage.</li>
                    <li>Requests to erase a held customer&apos;s data are refused.</li>
                  </ul>
                  <p className="text-sm text-muted-foreground">
                    Sales, stock, accounts, VAT records and the audit log are never removed anyway;
                    a hold matters for records with shorter periods, such as messages, sessions and
                    personal details.
                  </p>
                </section>
                {recordHref ? (
                  <Link
                    href={recordHref}
                    className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                  >
                    <ExternalLink aria-hidden className="size-4" />
                    Open the held record
                  </Link>
                ) : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "legal_hold", entityId: data.id }}
      />
      <Dialog open={releasing} onOpenChange={setReleasing}>
        <DialogContent>
          {releasing ? <ReleaseForm data={data} onDone={() => setReleasing(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReleaseForm({ data, onDone }: { data: LegalHoldDto; onDone: () => void }) {
  const mutation = useHoldMutation();
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reason.trim()) return setProblem("Write why the hold ends");
        setProblem(null);
        mutation.mutate(
          { path: `/legal-holds/${data.id}/release`, body: { reason: reason.trim() } },
          {
            onSuccess: () => {
              toast.success("Legal hold released");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Release the hold</DialogTitle>
        <DialogDescription>
          {subjectText(data)}, {data.reference}. Once released, the records follow the normal
          periods again and the next clean-up may remove them. A released hold cannot be reopened;
          place a new one if needed.
        </DialogDescription>
      </DialogHeader>
      <Field id="release-reason" label="Why the hold ends" required>
        <Textarea
          id="release-reason"
          value={reason}
          maxLength={LEGAL_HOLD_REASON_MAX}
          rows={3}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          Release hold
        </Button>
      </DialogFooter>
    </form>
  );
}
