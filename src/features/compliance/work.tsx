"use client";

import {
  businessDateOf,
  COMPLIANCE_TASK_STATUSES,
  FILING_KIND_LABELS,
  INSPECTION_AUTHORITIES,
  INSPECTION_AUTHORITY_LABELS,
  INSPECTION_OUTCOMES,
  paisa,
  uuidv7,
  type ComplianceTaskDto,
  type FileDto,
  type FilingCalendarItemDto,
  type InspectionAuthority,
  type InspectionDto,
  type InspectionOutcome,
  type Paisa,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Gavel,
  HandCoins,
  Hand,
  Stamp,
  X,
} from "lucide-react";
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
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { MoneyAccountSelect } from "@/features/finance/common";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { calendarWindow, FILING_STATUS, OUTCOME, periodLabel, TASK_STATUS } from "./model";
import {
  complianceKeys,
  Fact,
  FileLinks,
  ScansField,
  useComplianceMutation,
} from "./registers-parts";

const today = () => businessDateOf(new Date());

// CMP-02: renewal tasks ---------------------------------------------------------------------------

const subjectHref = (task: ComplianceTaskDto) =>
  task.subjectType === "licence"
    ? `/compliance/licences/${task.subjectId}`
    : `/compliance/scales/${task.subjectId}`;

/** CMP-02: renewals opened before a licence or scale lapses; take one, close it when renewed. */
export function TasksList() {
  const { can, me } = useSession();
  const manage = can("compliance.manage");
  const mutation = useComplianceMutation<ComplianceTaskDto>();
  const [cancelling, setCancelling] = useState<ComplianceTaskDto | null>(null);
  const [opened, setOpened] = useState<ComplianceTaskDto | null>(null);
  const router = useRouter();
  const screen = useListScreen<ComplianceTaskDto>({
    screen: "compliance.tasks",
    path: "/compliance/tasks",
    queryKey: (query) => complianceKeys.list("tasks", query),
    sort: "dueOn",
    filters: { status: "open", mine: "" },
  });
  const { state, update } = screen;
  const patch = (task: ComplianceTaskDto, body: object, done: string) =>
    mutation.mutate(
      { method: "patch", path: `/compliance/tasks/${task.id}`, body },
      {
        onSuccess: () => toast.success(done),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const columns: ColumnDef<ComplianceTaskDto>[] = [
    {
      id: "title",
      header: "Renewal",
      cell: ({ row }) => (
        <Link href={subjectHref(row.original)} className="flex min-w-40 flex-col hover:underline">
          <span className="font-medium">{row.original.title}</span>
          <span className="text-xs text-muted-foreground">
            {row.original.branch
              ? `${row.original.branch.code} · ${row.original.branch.name}`
              : "Company"}
          </span>
        </Link>
      ),
      meta: { label: "Renewal", csv: (row) => row.title },
    },
    {
      id: "dueOn",
      header: "Due",
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-1">
          {formatDate(row.original.dueOn)}
          {row.original.overdue ? <Badge tone="destructive">Overdue</Badge> : null}
        </span>
      ),
      meta: { label: "Due", sortField: "dueOn", csv: (row) => row.dueOn },
    },
    {
      id: "assignee",
      header: "With",
      cell: ({ row }) => row.original.assignee?.name ?? "Nobody yet",
      meta: { label: "With", csv: (row) => row.assignee?.name ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const shown = TASK_STATUS[row.original.status];
        return <Badge tone={shown.tone}>{shown.label}</Badge>;
      },
      meta: { label: "Status", csv: (row) => TASK_STATUS[row.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Renewals"
        description="A task opens before each licence or scale verification lapses. Take it, renew it, then record the new licence or verification: the task closes by itself."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={setOpened}
        caption="Renewal tasks"
        exportName="renewal-tasks"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...COMPLIANCE_TASK_STATUSES.map((status) => ({
                    value: status,
                    label: TASK_STATUS[status].label,
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "mine",
                label: "Whose",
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
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.title}</span>
              <Badge tone={TASK_STATUS[row.status].tone}>{TASK_STATUS[row.status].label}</Badge>
            </div>
            <span className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
              Due {formatDate(row.dueOn)}
              {row.overdue ? <Badge tone="destructive">Overdue</Badge> : null}·{" "}
              {row.assignee?.name ?? "Nobody yet"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ClipboardList}
            title={screen.filtered ? "No tasks match" : "No renewal tasks"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Tasks open by themselves before a licence or scale lapses."
            }
          />
        }
      />
      <Dialog open={opened !== null} onOpenChange={(open) => (open ? undefined : setOpened(null))}>
        <DialogContent>
          {opened ? (
            <div className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>{opened.title}</DialogTitle>
                <DialogDescription>
                  {opened.branch ? `${opened.branch.code} · ${opened.branch.name}` : "Company"} ·
                  due {formatDate(opened.dueOn)} · {opened.assignee?.name ?? "nobody has it yet"}
                </DialogDescription>
              </DialogHeader>
              {opened.note ? <p className="text-sm">{opened.note}</p> : null}
              <p className="text-sm text-muted-foreground">
                Renew it with the authority, then record the new{" "}
                {opened.subjectType === "licence" ? "licence" : "verification"}: this task closes by
                itself.
              </p>
              <DialogFooter className="flex-wrap gap-2">
                {manage && opened.status === "open" ? (
                  <>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setCancelling(opened);
                        setOpened(null);
                      }}
                    >
                      <X aria-hidden />
                      Not needed
                    </Button>
                    {opened.assignee?.id === me.user.id ? null : (
                      <Button
                        variant="outline"
                        onClick={() => {
                          patch(opened, { assigneeUserId: me.user.id }, "The task is yours");
                          setOpened(null);
                        }}
                      >
                        <Hand aria-hidden />
                        Take it
                      </Button>
                    )}
                  </>
                ) : null}
                <Button onClick={() => router.push(subjectHref(opened))}>
                  Open the {opened.subjectType === "licence" ? "licence" : "scale"}
                </Button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => (open ? undefined : setCancelling(null))}
        title="Close this task without renewing?"
        description="For a licence no longer needed. Say why; the note stays on the task."
        confirmLabel="Close the task"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(note) => {
          if (!cancelling) return;
          patch(cancelling, { status: "cancelled", note }, "Task closed");
          setCancelling(null);
        }}
      />
    </>
  );
}

// CMP-04: inspections ---------------------------------------------------------------------------

const inspectionRoute = (id: string) => `/compliance/inspections/${id}`;

function OutcomeBadge({ data }: { data: InspectionDto }) {
  const shown = OUTCOME[data.outcome];
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={shown.tone}>{shown.label}</Badge>
      {data.outcome === "fine" && !data.fine ? <Badge tone="warning">Fine unpaid</Badge> : null}
      {data.followUpOn && !data.followUpClosedOn ? (
        <Badge tone="info">Follow-up {formatDate(data.followUpOn)}</Badge>
      ) : null}
    </span>
  );
}

const inspectionColumns: ColumnDef<InspectionDto>[] = [
  {
    id: "visitedOn",
    header: "Visit",
    cell: ({ row }) => (
      <Link
        href={inspectionRoute(row.original.id)}
        className="flex min-w-36 flex-col hover:underline"
      >
        <span className="font-medium">{INSPECTION_AUTHORITY_LABELS[row.original.authority]}</span>
        <span className="text-xs text-muted-foreground">{formatDate(row.original.visitedOn)}</span>
      </Link>
    ),
    meta: { label: "Visit", sortField: "visitedOn", csv: (row) => row.visitedOn },
  },
  {
    id: "branch",
    header: "Site",
    cell: ({ row }) => `${row.original.branch.code} · ${row.original.branch.name}`,
    meta: { label: "Site", csv: (row) => row.branch.code },
  },
  {
    id: "fine",
    header: "Fine",
    cell: ({ row }) =>
      row.original.finePaisa > 0 ? <Money value={paisa(row.original.finePaisa)} /> : "—",
    meta: { label: "Fine", align: "right", csv: (row) => (row.finePaisa / 100).toFixed(2) },
  },
  {
    id: "outcome",
    header: "Outcome",
    cell: ({ row }) => <OutcomeBadge data={row.original} />,
    meta: { label: "Outcome", csv: (row) => OUTCOME[row.outcome].label },
  },
];

/** CMP-04: inspections and raids by authority, their findings, fines and follow-ups. */
export function InspectionsList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<InspectionDto>({
    screen: "compliance.inspections",
    path: "/compliance/inspections",
    queryKey: (query) => complianceKeys.list("inspections", query),
    sort: "-visitedOn",
    filters: { authority: "", outcome: "", branchId: "", unpaid: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Inspections"
        description="Visits by mobile courts, the consumer rights directorate, BSTI, BFSA, the city corporation and others: what they found, any fine and its payment, and the follow-up."
        actions={
          can("compliance.manage")
            ? [
                {
                  label: "Record an inspection",
                  icon: Gavel,
                  onSelect: () => router.push("/compliance/inspections/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={inspectionColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(inspectionRoute(row.id))}
        caption="Inspections"
        exportName="inspections"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "authority",
                label: "Authority",
                value: state.filters.authority ?? "",
                options: [
                  { value: "", label: "Any authority" },
                  ...INSPECTION_AUTHORITIES.map((value) => ({
                    value,
                    label: INSPECTION_AUTHORITY_LABELS[value],
                  })),
                ],
                onChange: (authority) => update({ authority }),
              },
              {
                key: "outcome",
                label: "Outcome",
                value: state.filters.outcome ?? "",
                options: [
                  { value: "", label: "Any outcome" },
                  ...INSPECTION_OUTCOMES.map((value) => ({ value, label: OUTCOME[value].label })),
                ],
                onChange: (outcome) => update({ outcome }),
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
                key: "unpaid",
                label: "Fines",
                value: state.filters.unpaid ?? "",
                options: [
                  { value: "", label: "Paid or not" },
                  { value: "true", label: "Unpaid only" },
                ],
                onChange: (unpaid) => update({ unpaid }),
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
              <span className="font-medium">{INSPECTION_AUTHORITY_LABELS[row.authority]}</span>
              {row.finePaisa > 0 ? (
                <Money value={paisa(row.finePaisa)} className="font-semibold" />
              ) : null}
            </div>
            <span className="text-sm">
              {formatDate(row.visitedOn)} · {row.branch.code} · {row.branch.name}
            </span>
            <OutcomeBadge data={row} />
          </div>
        )}
        empty={
          <EmptyState
            icon={Gavel}
            title={screen.filtered ? "No inspections match" : "No inspections recorded"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record each visit by an authority, with what was found and any fine."
            }
          />
        }
      />
    </>
  );
}

/** CMP-04: record an inspection as it happened. */
export function InspectionNew() {
  const router = useRouter();
  const mutation = useComplianceMutation<InspectionDto>();
  const branches = useAllBranches("active");
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState("");
  const [visitedOn, setVisitedOn] = useState(today);
  const [authority, setAuthority] = useState<InspectionAuthority | "">("");
  const [officer, setOfficer] = useState("");
  const [caseNo, setCaseNo] = useState("");
  const [findings, setFindings] = useState("");
  const [outcome, setOutcome] = useState<InspectionOutcome | "">("");
  const [fine, setFine] = useState<Paisa | null>(null);
  const [actions, setActions] = useState("");
  const [followUpOn, setFollowUpOn] = useState("");
  const [files, setFiles] = useState<FileDto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clear = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  return (
    <>
      <PageHeader
        title="Record an inspection"
        breadcrumbs={[{ label: "Inspections", href: "/compliance/inspections" }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(branchId || authority || findings)}
        pending={mutation.isPending}
        submitLabel="Record inspection"
        onCancel={() => router.push("/compliance/inspections")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!branchId) problems.branchId = "Choose the site";
          if (!authority) problems.authority = "Choose who came";
          if (!findings.trim()) problems.findings = "Write what they found";
          if (!outcome) problems.outcome = "Choose the outcome";
          if (outcome === "fine" && (fine === null || fine <= 0))
            problems.finePaisa = "Enter the fine";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              method: "post",
              path: "/compliance/inspections",
              body: {
                id,
                branchId,
                visitedOn,
                authority,
                officerName: officer.trim() || null,
                caseNo: caseNo.trim() || null,
                findings: findings.trim(),
                outcome,
                finePaisa: outcome === "fine" ? fine : 0,
                correctiveActions: actions.trim() || null,
                followUpOn: followUpOn || null,
                fileIds: files.map((file) => file.id),
              },
            },
            {
              onSuccess: (created) => {
                toast.success("Inspection recorded");
                router.push(inspectionRoute(created.id));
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
        <FormSection title="The visit">
          <Field id="inspection-branch" label="Site" required error={errors.branchId || undefined}>
            <SelectControl
              id="inspection-branch"
              value={branchId}
              onChange={(value) => {
                setBranchId(value);
                clear("branchId");
              }}
              placeholder={branches.isPending ? "Loading…" : "Choose"}
              invalid={Boolean(errors.branchId)}
              describedById={errors.branchId ? "inspection-branch-error" : undefined}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          <Field id="inspection-date" label="Visited on" required>
            <Input
              id="inspection-date"
              type="date"
              value={visitedOn}
              max={today()}
              onChange={(event) => setVisitedOn(event.target.value)}
            />
          </Field>
          <Field
            id="inspection-authority"
            label="Authority"
            required
            error={errors.authority || undefined}
          >
            <SelectControl
              id="inspection-authority"
              value={authority}
              onChange={(value) => {
                setAuthority(value as InspectionAuthority);
                clear("authority");
              }}
              placeholder="Choose"
              invalid={Boolean(errors.authority)}
              describedById={errors.authority ? "inspection-authority-error" : undefined}
              options={INSPECTION_AUTHORITIES.map((value) => ({
                value,
                label: INSPECTION_AUTHORITY_LABELS[value],
              }))}
            />
          </Field>
          <Field id="inspection-officer" label="Officer">
            <Input
              id="inspection-officer"
              value={officer}
              maxLength={120}
              onChange={(event) => setOfficer(event.target.value)}
            />
          </Field>
          <Field id="inspection-case" label="Case or notice number">
            <Input
              id="inspection-case"
              value={caseNo}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => setCaseNo(event.target.value)}
            />
          </Field>
          <Field
            id="inspection-findings"
            label="What they found"
            required
            error={errors.findings || undefined}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("inspection-findings", errors.findings || undefined)}
              value={findings}
              maxLength={4000}
              rows={4}
              onChange={(event) => {
                setFindings(event.target.value);
                clear("findings");
              }}
            />
          </Field>
        </FormSection>
        <FormSection title="Outcome">
          <Field
            id="inspection-outcome"
            label="Outcome"
            required
            error={errors.outcome || undefined}
          >
            <SelectControl
              id="inspection-outcome"
              value={outcome}
              onChange={(value) => {
                setOutcome(value as InspectionOutcome);
                clear("outcome");
              }}
              placeholder="Choose"
              invalid={Boolean(errors.outcome)}
              describedById={errors.outcome ? "inspection-outcome-error" : undefined}
              options={INSPECTION_OUTCOMES.map((value) => ({ value, label: OUTCOME[value].label }))}
            />
          </Field>
          {outcome === "fine" ? (
            <Field id="inspection-fine" label="Fine" required error={errors.finePaisa || undefined}>
              <MoneyInput
                {...describedBy("inspection-fine", errors.finePaisa || undefined)}
                value={fine}
                onChange={(value) => {
                  setFine(value);
                  clear("finePaisa");
                }}
                onInputError={(message) =>
                  setErrors((current) => ({ ...current, finePaisa: message ?? "" }))
                }
              />
            </Field>
          ) : null}
          <Field id="inspection-actions" label="What we will put right" className="md:col-span-2">
            <Textarea
              id="inspection-actions"
              value={actions}
              maxLength={4000}
              onChange={(event) => setActions(event.target.value)}
            />
          </Field>
          <Field
            id="inspection-follow"
            label="Follow-up by"
            hint="When it must be put right or rechecked"
          >
            <Input
              id="inspection-follow"
              type="date"
              value={followUpOn}
              min={visitedOn}
              onChange={(event) => setFollowUpOn(event.target.value)}
            />
          </Field>
          <ScansField files={files} onChange={setFiles} />
        </FormSection>
      </FormLayout>
    </>
  );
}

/** CMP-04: one inspection — findings, the fine and its payment, the follow-up. */
export function InspectionPage({ id }: { id: string }) {
  const { can } = useSession();
  const [dialog, setDialog] = useState<"pay" | "close" | null>(null);
  const item = useQuery({
    queryKey: complianceKeys.one("inspections", id),
    queryFn: () => api.get<InspectionDto>(`/compliance/inspections/${id}`),
  });
  const crumbs = [{ label: "Inspections", href: "/compliance/inspections" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Inspection" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const manage = can("compliance.manage");
  const canPay = manage && can("expense.create") && data.outcome === "fine" && !data.fine;
  const canClose = manage && data.followUpOn !== null && data.followUpClosedOn === null;
  return (
    <>
      <DocumentPage
        title={INSPECTION_AUTHORITY_LABELS[data.authority]}
        breadcrumbs={[...crumbs, { label: formatDate(data.visitedOn) }]}
        status={<OutcomeBadge data={data} />}
        facts={[
          { label: "Site", value: `${data.branch.code} · ${data.branch.name}` },
          { label: "Visited", value: formatDate(data.visitedOn) },
          { label: "Officer", value: data.officerName ?? "—" },
          { label: "Case", value: data.caseNo ?? "—" },
          ...(data.finePaisa > 0
            ? [
                {
                  label: "Fine",
                  value: <Money value={paisa(data.finePaisa)} className="font-medium" />,
                },
              ]
            : []),
        ]}
        primaryAction={
          canPay ? (
            <Button onClick={() => setDialog("pay")}>
              <HandCoins aria-hidden />
              Record the fine paid
            </Button>
          ) : canClose ? (
            <Button onClick={() => setDialog("close")}>
              <ClipboardCheck aria-hidden />
              Close the follow-up
            </Button>
          ) : undefined
        }
        actions={
          canPay && canClose
            ? [
                {
                  label: "Close the follow-up",
                  icon: ClipboardCheck,
                  onSelect: () => setDialog("close"),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "inspection",
            label: "Inspection",
            content: (
              <div className="flex max-w-3xl flex-col gap-4">
                <section aria-labelledby="findings-title" className="flex flex-col gap-1">
                  <h2 id="findings-title" className="font-semibold">
                    What they found
                  </h2>
                  <p className="text-sm break-words whitespace-pre-line">{data.findings}</p>
                </section>
                {data.correctiveActions ? (
                  <section aria-labelledby="actions-title" className="flex flex-col gap-1">
                    <h2 id="actions-title" className="font-semibold">
                      What we will put right
                    </h2>
                    <p className="text-sm break-words whitespace-pre-line">
                      {data.correctiveActions}
                    </p>
                  </section>
                ) : null}
                <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                  {data.outcome === "fine" ? (
                    <Fact label="Fine paid">
                      {data.fine
                        ? `${formatDate(data.fine.paidOn)} · ${data.fine.reference}`
                        : "Not yet"}
                    </Fact>
                  ) : null}
                  <Fact label="Follow-up">
                    {data.followUpOn
                      ? data.followUpClosedOn
                        ? `Closed ${formatDate(data.followUpClosedOn)}`
                        : `By ${formatDate(data.followUpOn)}`
                      : "None"}
                  </Fact>
                  {data.followUpNote ? (
                    <Fact label="Follow-up note">{data.followUpNote}</Fact>
                  ) : null}
                </dl>
                <FileLinks fileIds={data.fileIds} />
                <p className="text-sm text-muted-foreground">
                  Recorded {formatDateTime(data.createdAt)}
                  {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "inspection", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? undefined : setDialog(null))}>
        <DialogContent>
          {dialog === "pay" ? (
            <PayFineForm data={data} onDone={() => setDialog(null)} />
          ) : dialog === "close" ? (
            <CloseFollowUpForm data={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PayFineForm({ data, onDone }: { data: InspectionDto; onDone: () => void }) {
  const mutation = useComplianceMutation();
  const [id] = useState(uuidv7);
  const [accountId, setAccountId] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [reference, setReference] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!accountId) return setProblem("Choose where the money came from");
        if (!reference.trim()) return setProblem("Enter the receipt or challan number");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/compliance/inspections/${data.id}/fine-payment`,
            body: { id, cashAccountId: accountId, paidOn, reference: reference.trim() },
          },
          {
            onSuccess: () => {
              toast.success("Fine recorded as paid");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record the fine paid</DialogTitle>
        <DialogDescription>
          <Money value={paisa(data.finePaisa)} /> to {INSPECTION_AUTHORITY_LABELS[data.authority]}.
          It is booked as an expense (fines and penalties).
        </DialogDescription>
      </DialogHeader>
      <Field id="fine-account" label="Paid from" required>
        <MoneyAccountSelect
          id="fine-account"
          value={accountId}
          onChange={setAccountId}
          branchId={data.branch.id}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="fine-date" label="Paid on" required>
          <Input
            id="fine-date"
            type="date"
            value={paidOn}
            min={data.visitedOn}
            onChange={(event) => setPaidOn(event.target.value)}
          />
        </Field>
        <Field id="fine-reference" label="Receipt or challan" required>
          <Input
            id="fine-reference"
            value={reference}
            maxLength={60}
            autoComplete="off"
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
      </div>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record payment
        </Button>
      </DialogFooter>
    </form>
  );
}

function CloseFollowUpForm({ data, onDone }: { data: InspectionDto; onDone: () => void }) {
  const mutation = useComplianceMutation();
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!note.trim()) return setProblem("Say what was done");
        mutation.mutate(
          {
            method: "post",
            path: `/compliance/inspections/${data.id}/follow-up/close`,
            body: { note: note.trim() },
          },
          {
            onSuccess: () => {
              toast.success("Follow-up closed");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Close the follow-up</DialogTitle>
        <DialogDescription>What was put right, and how it was checked.</DialogDescription>
      </DialogHeader>
      <Field id="follow-note" label="What was done" required>
        <Textarea
          id="follow-note"
          value={note}
          maxLength={1000}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Close follow-up
        </Button>
      </DialogFooter>
    </form>
  );
}

// CMP-05: filing calendar -----------------------------------------------------------------------

/** CMP-05: VAT returns, withholding deposits and returns — when each is due and whether it is done. */
export function FilingCalendar() {
  const { can } = useSession();
  const [range, setRange] = useState(() => calendarWindow(today()));
  const [marking, setMarking] = useState<FilingCalendarItemDto | null>(null);
  const calendar = useQuery({
    queryKey: complianceKeys.list("calendar", range),
    queryFn: () => api.get<FilingCalendarItemDto[]>("/compliance/calendar", { query: range }),
    enabled: Boolean(range.from && range.to && range.from <= range.to),
  });
  const markable = (item: FilingCalendarItemDto) =>
    item.status !== "done" &&
    (item.kind === "vat_return" || item.kind === "tds_quarterly_return") &&
    can("compliance.manage");
  const doneText = (item: FilingCalendarItemDto) =>
    item.doneOn
      ? `${formatDate(item.doneOn)}${item.reference ? ` · ${item.reference}` : ""}`
      : null;
  const action = (item: FilingCalendarItemDto) =>
    markable(item) ? (
      <Button
        size="sm"
        variant="outline"
        onClick={() => setMarking(item)}
        aria-label={`Mark ${FILING_KIND_LABELS[item.kind]} for ${periodLabel(item.period)} as filed`}
      >
        <Stamp aria-hidden />
        Mark filed
      </Button>
    ) : item.status !== "done" &&
      item.kind !== "vat_return" &&
      item.kind !== "tds_quarterly_return" ? (
      <span className="text-xs text-muted-foreground">Done when the deposit is booked</span>
    ) : null;
  return (
    <>
      <PageHeader
        title="Filing calendar"
        description="When each VAT return, withholding deposit and quarterly return is due, and whether it is done. Deposits show done once they are booked; returns are marked by hand with the acknowledgement number."
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="calendar-from">From</Label>
          <Input
            id="calendar-from"
            type="date"
            value={range.from}
            max={range.to}
            onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))}
            className="w-44"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="calendar-to">To</Label>
          <Input
            id="calendar-to"
            type="date"
            value={range.to}
            min={range.from}
            onChange={(event) => setRange((current) => ({ ...current, to: event.target.value }))}
            className="w-44"
          />
        </div>
      </div>
      {calendar.isPending ? (
        <PageSkeleton rows={4} />
      ) : calendar.isError ? (
        <ErrorState error={calendar.error} onRetry={() => void calendar.refetch()} />
      ) : calendar.data.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="Nothing due in these dates"
          description="Try a wider range."
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">Filings</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Due
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Filing
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Still to deposit
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Done
                  </th>
                </tr>
              </thead>
              <tbody>
                {calendar.data.map((item) => (
                  <tr
                    key={`${item.kind}-${item.period}-${item.legalEntity?.id ?? ""}`}
                    className="border-b last:border-0"
                  >
                    <td className="px-4 py-2 whitespace-nowrap">{formatDate(item.dueOn)}</td>
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      <span className="flex flex-col">
                        <span className="font-medium">{FILING_KIND_LABELS[item.kind]}</span>
                        <span className="text-xs text-muted-foreground">
                          {periodLabel(item.period)}
                          {item.legalEntity ? ` · ${item.legalEntity.name}` : ""}
                        </span>
                      </span>
                    </th>
                    <td className="px-4 py-2">
                      <Badge tone={FILING_STATUS[item.status].tone}>
                        {FILING_STATUS[item.status].label}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {item.outstandingPaisa === null ? (
                        "—"
                      ) : (
                        <Money value={paisa(item.outstandingPaisa)} />
                      )}
                    </td>
                    <td className="px-4 py-2">{doneText(item) ?? action(item)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col gap-2 md:hidden" aria-label="Filings">
            {calendar.data.map((item) => (
              <li
                key={`${item.kind}-${item.period}-${item.legalEntity?.id ?? ""}`}
                className="flex flex-col gap-1 rounded-lg border bg-card p-4 text-sm"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{FILING_KIND_LABELS[item.kind]}</span>
                  <Badge tone={FILING_STATUS[item.status].tone}>
                    {FILING_STATUS[item.status].label}
                  </Badge>
                </span>
                <span className="text-muted-foreground">
                  {periodLabel(item.period)} · due {formatDate(item.dueOn)}
                  {item.legalEntity ? ` · ${item.legalEntity.name}` : ""}
                </span>
                {item.outstandingPaisa !== null && item.outstandingPaisa > 0 ? (
                  <span>
                    Still to deposit <Money value={paisa(item.outstandingPaisa)} />
                  </span>
                ) : null}
                <span className="self-start">{doneText(item) ?? action(item)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <Dialog
        open={marking !== null}
        onOpenChange={(open) => (open ? undefined : setMarking(null))}
      >
        <DialogContent>
          {marking ? <MarkFiledForm item={marking} onDone={() => setMarking(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function MarkFiledForm({ item, onDone }: { item: FilingCalendarItemDto; onDone: () => void }) {
  const mutation = useComplianceMutation();
  const [id] = useState(uuidv7);
  const [filedOn, setFiledOn] = useState(today);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!reference.trim()) return setProblem("Enter the acknowledgement number");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/compliance/filings",
            body: {
              id,
              kind: item.kind,
              period: item.period,
              legalEntityId: item.legalEntity?.id ?? null,
              filedOn,
              reference: reference.trim(),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success(`${FILING_KIND_LABELS[item.kind]} marked filed`);
              onDone();
            },
            onError: (failure) =>
              setProblem(
                failure instanceof ApiError && failure.rule === "COMPLIANCE_STATE"
                  ? "This filing is already marked as filed"
                  : errorMessage(failure),
              ),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Mark as filed</DialogTitle>
        <DialogDescription>
          {FILING_KIND_LABELS[item.kind]} for {periodLabel(item.period)}
          {item.legalEntity ? ` (${item.legalEntity.name})` : ""}, due {formatDate(item.dueOn)}.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="filed-on" label="Filed on" required>
          <Input
            id="filed-on"
            type="date"
            value={filedOn}
            max={today()}
            onChange={(event) => setFiledOn(event.target.value)}
          />
        </Field>
        <Field id="filed-reference" label="Acknowledgement number" required>
          <Input
            id="filed-reference"
            value={reference}
            maxLength={80}
            autoComplete="off"
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
      </div>
      <Field id="filed-note" label="Note" hint="Optional">
        <Textarea
          id="filed-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          <CheckCircle2 aria-hidden />
          Mark filed
        </Button>
      </DialogFooter>
    </form>
  );
}
