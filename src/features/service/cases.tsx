"use client";

import {
  businessDateOf,
  CONSUMER_CASE_AUTHORITIES,
  CONSUMER_CASE_AUTHORITY_LABELS,
  CONSUMER_CASE_EVENT_LABELS,
  CONSUMER_CASE_OUTCOMES,
  CONSUMER_CASE_STATUS_LABELS,
  CONSUMER_CASE_STATUSES,
  formatTakaPlain,
  MANUAL_CONSUMER_CASE_EVENTS,
  paisa,
  uuidv7,
  type ConsumerCaseAuthority,
  type ConsumerCaseDetailDto,
  type ConsumerCaseDto,
  type ConsumerCaseEventDto,
  type ConsumerCaseOutcome,
  type ConsumerCaseStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarPlus, Gavel, Pencil, Plus, Receipt, Scale } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { FileLinks, ScansField } from "@/features/compliance/registers-parts";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { canFindPeople, PersonPicker } from "@/features/workflow/people";
import { formatDate, formatDateTime } from "@/lib/format";
import { serviceKeys, useConsumerCase, useServiceMutation } from "./api";
import {
  amountDue,
  canRecordPayment,
  caseBody,
  caseProblems,
  CASE_STATUS_TONES,
  complainantShare,
  decisionBody,
  decisionProblems,
  editBody,
  editFormOf,
  editProblems,
  emptyCase,
  emptyDecision,
  emptyPayment,
  emptyStep,
  hasCompensation,
  isOpenCase,
  paymentBody,
  paymentProblems,
  replyText,
  sectionsText,
  stepBody,
  stepProblems,
  type CaseEditForm,
  type CaseForm,
  type DecisionForm,
  type PaymentForm,
  type StepForm,
  type StepKind,
} from "./case-model";
import { CONSUMER_CASES, TICKETS } from "./nav";
import { RefPicker } from "./service-ui";
import type { Ref } from "./ticket-model";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

/**
 * SVC-07 (D-219): complaints made against the business to the consumer-rights directorate
 * (DNCRP), a mobile court or a court — the notice, the reply, hearings, the decision with any fine
 * and the complainant's share, and the payment. Each step is kept; the fine itself is booked as an
 * expense, which the payment can point to.
 */

const today = () => businessDateOf(new Date());

const options = <T extends string>(
  values: readonly T[],
  labels: Readonly<Record<T, string>>,
): { value: string; label: string }[] => values.map((value) => ({ value, label: labels[value] }));

const OUTCOME_LABELS: Readonly<Record<ConsumerCaseOutcome, string>> = {
  settled: "Settled with the complainant",
  penalised: "Fined",
  dismissed: "Dismissed",
  withdrawn: "Withdrawn by the complainant",
};

export function CaseStatusBadge({ status }: { status: ConsumerCaseStatus }) {
  return <Badge tone={CASE_STATUS_TONES[status]}>{CONSUMER_CASE_STATUS_LABELS[status]}</Badge>;
}

/** The status, and a red "reply overdue" while the authority still waits. */
function CaseBadges({ consumerCase }: { consumerCase: ConsumerCaseDto }) {
  return (
    <span className="flex flex-wrap gap-1">
      <CaseStatusBadge status={consumerCase.status} />
      {consumerCase.replyOverdue ? <Badge tone="destructive">Reply overdue</Badge> : null}
    </span>
  );
}

const authorityText = (consumerCase: Pick<ConsumerCaseDto, "authority">) =>
  CONSUMER_CASE_AUTHORITY_LABELS[consumerCase.authority];

// List --------------------------------------------------------------------------------------------

const columns: ColumnDef<ConsumerCaseDto>[] = [
  {
    id: "referenceNo",
    header: "Case",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-mono whitespace-nowrap">{row.original.referenceNo}</span>
        <span className="text-xs text-muted-foreground">{authorityText(row.original)}</span>
      </span>
    ),
    meta: {
      label: "Case",
      csv: (consumerCase) => `${consumerCase.referenceNo} (${authorityText(consumerCase)})`,
    },
  },
  {
    id: "complainant",
    header: "Complainant",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.complainantName}</span>
        <span className="line-clamp-1 text-xs text-muted-foreground">
          {row.original.allegation}
        </span>
      </span>
    ),
    meta: { label: "Complainant", csv: (consumerCase) => consumerCase.complainantName },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <CaseBadges consumerCase={row.original} />,
    meta: {
      label: "Status",
      csv: (consumerCase) =>
        `${CONSUMER_CASE_STATUS_LABELS[consumerCase.status]}${consumerCase.replyOverdue ? " (reply overdue)" : ""}`,
    },
  },
  {
    id: "receivedOn",
    header: "Notice",
    cell: ({ row }) => formatDate(row.original.receivedOn),
    meta: {
      label: "Notice",
      sortField: "receivedOn",
      csv: (consumerCase) => consumerCase.receivedOn,
    },
  },
  {
    id: "respondBy",
    header: "Reply by",
    cell: ({ row }) => (row.original.respondBy ? formatDate(row.original.respondBy) : "—"),
    meta: {
      label: "Reply by",
      sortField: "respondBy",
      lowPriority: true,
      csv: (consumerCase) => consumerCase.respondBy ?? "",
    },
  },
  {
    id: "nextHearingOn",
    header: "Next hearing",
    cell: ({ row }) => (row.original.nextHearingOn ? formatDate(row.original.nextHearingOn) : "—"),
    meta: {
      label: "Next hearing",
      sortField: "nextHearingOn",
      lowPriority: true,
      csv: (consumerCase) => consumerCase.nextHearingOn ?? "",
    },
  },
  {
    id: "due",
    header: "Fine and compensation",
    cell: ({ row }) => (row.original.decidedOn ? <Money value={amountDue(row.original)} /> : "—"),
    meta: {
      label: "Fine and compensation",
      align: "right",
      lowPriority: true,
      csv: (consumerCase) =>
        consumerCase.decidedOn ? formatTakaPlain(amountDue(consumerCase)) : "",
    },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: {
      label: "Branch",
      lowPriority: true,
      csv: (consumerCase) => consumerCase.branch.name,
    },
  },
];

function NewCaseButton() {
  const { can } = useSession();
  if (!can("consumer_case.manage")) return null;
  return (
    <Button asChild>
      <Link href={`${CONSUMER_CASES}/new`}>
        <Plus aria-hidden />
        Log a case
      </Link>
    </Button>
  );
}

/** SVC-07: the log of consumer-rights cases, open ones first. */
export function ConsumerCasesList() {
  const router = useRouter();
  const { me } = useSession();
  const screen = useListScreen<ConsumerCaseDto>({
    screen: "service.consumer-cases",
    path: "/consumer-cases",
    queryKey: (query) => [...serviceKeys.cases, "list", query],
    sort: "-receivedOn",
    sortFields: ["receivedOn", "respondBy", "nextHearingOn"],
    filters: { open: "true", status: "", authority: "", branchId: "" },
  });
  const { state, update } = screen;
  const add = <NewCaseButton />;
  return (
    <>
      <PageHeader
        title="Consumer cases"
        description="Complaints made against the shop to the consumer-rights directorate (DNCRP), a mobile court or a court: the notice, the reply, hearings, the decision and payment."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(consumerCase) => consumerCase.id}
        onOpen={(consumerCase) => router.push(`${CONSUMER_CASES}/${consumerCase.id}`)}
        caption="Consumer cases"
        exportName="consumer-cases"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search case number or complainant",
            }}
            filters={[
              {
                key: "open",
                label: "Open or closed",
                value: state.filters.open ?? "",
                options: [
                  { value: "", label: "Every case" },
                  { value: "true", label: "Still open" },
                  { value: "false", label: "Decided" },
                ],
                onChange: (open) => update({ open }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...options(CONSUMER_CASE_STATUSES, CONSUMER_CASE_STATUS_LABELS),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "authority",
                label: "Authority",
                value: state.filters.authority ?? "",
                options: [
                  { value: "", label: "Any authority" },
                  ...options(CONSUMER_CASE_AUTHORITIES, CONSUMER_CASE_AUTHORITY_LABELS),
                ],
                onChange: (authority) => update({ authority }),
              },
              ...(me.branches.length > 1
                ? [
                    {
                      key: "branchId",
                      label: "Branch",
                      value: state.filters.branchId ?? "",
                      options: [
                        { value: "", label: "Every branch" },
                        ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                      ],
                      onChange: (branchId: string) => update({ branchId }),
                    },
                  ]
                : []),
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(consumerCase) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 break-all font-mono">{consumerCase.referenceNo}</span>
              <span className="shrink-0">
                <CaseBadges consumerCase={consumerCase} />
              </span>
            </div>
            <span className="font-medium">{consumerCase.complainantName}</span>
            <span className="text-sm text-muted-foreground">
              {authorityText(consumerCase)} · notice {formatDate(consumerCase.receivedOn)}
            </span>
            {replyText(consumerCase) ? (
              <span className="text-sm">{replyText(consumerCase)}</span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={Gavel}
            title={screen.filtered ? "No cases match" : "No consumer cases"}
            description={
              screen.filtered
                ? "Try another filter, or show every case."
                : "Log a case when a notice comes from DNCRP, a mobile court or a court about a customer's complaint."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

// New case ----------------------------------------------------------------------------------------

export function ConsumerCaseNew() {
  const router = useRouter();
  const { me, can, activeBranch } = useSession();
  const mutation = useServiceMutation<ConsumerCaseDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<CaseForm>(() => emptyCase(today()));
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems: Record<string, string> = {
    ...caseProblems(form, today()),
    ...(branchId ? {} : { branch: "Choose the branch" }),
  };
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<CaseForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    mutation.mutate(
      { method: "post", path: "/consumer-cases", body: caseBody(id, branchId, form) },
      {
        onSuccess: (consumerCase) => {
          setSaved(true);
          toast.success(`Case ${consumerCase.referenceNo} logged`);
          router.push(`${CONSUMER_CASES}/${consumerCase.id}`);
        },
        onError: (error) => {
          setId(uuidv7());
          setFormError(errorMessage(error));
        },
      },
    );
  };

  return (
    <>
      <PageHeader
        title="Log a consumer case"
        breadcrumbs={[{ label: "Consumer cases", href: CONSUMER_CASES }, { label: "New" }]}
        description="Enter the notice as it came. The reply, hearings, the decision and payment are added on the case afterwards."
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={touched && !saved}
        pending={mutation.isPending}
        submitLabel="Log the case"
        onCancel={() => router.push(CONSUMER_CASES)}
        error={<FormError message={formError} />}
      >
        <FormSection title="The notice">
          <Field id="case-authority" label="Authority" required>
            <SelectControl
              id="case-authority"
              value={form.authority}
              onChange={(authority) => set({ authority: authority as ConsumerCaseAuthority })}
              options={options(CONSUMER_CASE_AUTHORITIES, CONSUMER_CASE_AUTHORITY_LABELS)}
              placeholder="Choose"
            />
          </Field>
          <Field
            id="case-reference"
            label="Case or notice number"
            required
            error={shown("referenceNo")}
          >
            <Input
              id="case-reference"
              value={form.referenceNo}
              onChange={(event) => set({ referenceNo: event.target.value })}
              aria-invalid={Boolean(shown("referenceNo"))}
            />
          </Field>
          <Field id="case-received" label="Notice came on" required error={shown("receivedOn")}>
            <Input
              id="case-received"
              type="date"
              value={form.receivedOn}
              max={today()}
              onChange={(event) => set({ receivedOn: event.target.value })}
              aria-invalid={Boolean(shown("receivedOn"))}
            />
          </Field>
          <Field
            id="case-respond-by"
            label="Reply by"
            hint="The date the notice asks for a written reply."
            error={shown("respondBy")}
          >
            <Input
              id="case-respond-by"
              type="date"
              value={form.respondBy}
              min={form.receivedOn}
              onChange={(event) => set({ respondBy: event.target.value })}
              aria-invalid={Boolean(shown("respondBy"))}
            />
          </Field>
          {me.branches.length > 1 ? (
            <Field id="case-branch" label="Branch" required error={shown("branch")}>
              <SelectControl
                id="case-branch"
                value={branchId}
                onChange={(next) => {
                  setTouched(true);
                  setBranchId(next);
                }}
                options={me.branches.map((branch) => ({ value: branch.id, label: branch.name }))}
                placeholder="Choose the branch"
              />
            </Field>
          ) : null}
          {canFindPeople(can) ? (
            <Field id="case-owner" label="Handled by" hint="Reminded of the reply and hearings.">
              <PersonPicker
                id="case-owner"
                value={
                  form.assignedTo ? { id: form.assignedTo.id, name: form.assignedTo.label } : null
                }
                onChange={(person) =>
                  set({ assignedTo: person ? { id: person.id, label: person.name } : null })
                }
              />
            </Field>
          ) : null}
        </FormSection>
        <FormSection title="The complaint">
          <Field
            id="case-complainant"
            label="Complainant"
            required
            error={shown("complainantName")}
          >
            <Input
              id="case-complainant"
              value={form.complainantName}
              onChange={(event) => set({ complainantName: event.target.value })}
              aria-invalid={Boolean(shown("complainantName"))}
            />
          </Field>
          <Field id="case-phone" label="Complainant's phone" error={shown("complainantPhone")}>
            <Input
              id="case-phone"
              type="tel"
              inputMode="tel"
              value={form.complainantPhone}
              onChange={(event) => set({ complainantPhone: event.target.value })}
              aria-invalid={Boolean(shown("complainantPhone"))}
            />
          </Field>
          <Field
            id="case-allegation"
            label="What it alleges"
            required
            error={shown("allegation")}
            className="md:col-span-2"
          >
            <Textarea
              id="case-allegation"
              rows={4}
              value={form.allegation}
              onChange={(event) => set({ allegation: event.target.value })}
              aria-invalid={Boolean(shown("allegation"))}
            />
          </Field>
          <Field
            id="case-sections"
            label="Sections of the Act"
            hint="Consumer Rights Protection Act 2009, separated by commas, e.g. 45, 44(1)."
            error={shown("sections")}
          >
            <Input
              id="case-sections"
              value={form.sections}
              onChange={(event) => set({ sections: event.target.value })}
              aria-invalid={Boolean(shown("sections"))}
            />
          </Field>
          <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
        </FormSection>
        <CaseLinks
          value={form}
          onChange={(patch) => set(patch)}
          description="Optional. The customer, ticket and receipt it is about, from the same branch."
        />
      </FormLayout>
    </>
  );
}

/** The customer, ticket and receipt a case is about. */
function CaseLinks({
  value,
  onChange,
  description,
}: {
  value: Pick<CaseForm, "customer" | "ticket" | "sale">;
  onChange: (patch: Partial<Pick<CaseForm, "customer" | "ticket" | "sale">>) => void;
  description: string;
}) {
  return (
    <FormSection title="What it is about" description={description}>
      <Field id="case-customer" label="Customer">
        <RefPicker
          id="case-customer"
          kind="customer"
          value={value.customer}
          onChange={(customer) => onChange({ customer })}
        />
      </Field>
      <Field id="case-ticket" label="Ticket">
        <RefPicker
          id="case-ticket"
          kind="ticket"
          value={value.ticket}
          onChange={(ticket) => onChange({ ticket })}
        />
      </Field>
      <Field id="case-sale" label="Receipt">
        <RefPicker
          id="case-sale"
          kind="sale"
          value={value.sale}
          onChange={(sale) => onChange({ sale })}
        />
      </Field>
    </FormSection>
  );
}

// Case page ---------------------------------------------------------------------------------------

export function ConsumerCasePage({ id }: { id: string }) {
  const query = useConsumerCase(id);
  if (!query.data)
    return (
      <>
        <PageHeader
          title="Consumer case"
          breadcrumbs={[{ label: "Consumer cases", href: CONSUMER_CASES }]}
        />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <CaseDocument consumerCase={query.data} />;
}

type CaseDialog = "step" | "decision" | "payment" | "edit" | null;

function CaseDocument({ consumerCase }: { consumerCase: ConsumerCaseDetailDto }) {
  const holdActions = useLegalHoldActions();
  const { can } = useSession();
  const [dialog, setDialog] = useState<CaseDialog>(null);
  const manage = can("consumer_case.manage");
  const open = isOpenCase(consumerCase.status);
  const payable = manage && canRecordPayment(consumerCase);
  const close = () => setDialog(null);
  const reply = replyText(consumerCase);
  // While open the next step comes first; once decided, the payment if one is due.
  const step =
    manage && open ? (
      <Button onClick={() => setDialog("step")}>
        <CalendarPlus aria-hidden />
        Add a step
      </Button>
    ) : undefined;
  const pay = payable ? (
    <Button onClick={() => setDialog("payment")}>
      <Receipt aria-hidden />
      Record payment
    </Button>
  ) : undefined;
  const mainAction = step ?? pay;
  return (
    <>
      <DocumentPage
        title={`Case ${consumerCase.referenceNo}`}
        breadcrumbs={[
          { label: "Consumer cases", href: CONSUMER_CASES },
          { label: consumerCase.referenceNo },
        ]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <CaseBadges consumerCase={consumerCase} />
            <LegalHoldBadge subjectType="document" subjectId={consumerCase.id} />
          </span>
        }
        facts={[
          { label: "Authority", value: authorityText(consumerCase) },
          { label: "Notice", value: formatDate(consumerCase.receivedOn) },
          {
            label: "Reply by",
            value: consumerCase.respondBy ? formatDate(consumerCase.respondBy) : "Not set",
          },
          ...(consumerCase.nextHearingOn
            ? [{ label: "Next hearing", value: formatDate(consumerCase.nextHearingOn) }]
            : []),
          { label: "Handled by", value: consumerCase.assignedTo?.name ?? "Nobody yet" },
        ]}
        primaryAction={mainAction}
        actions={[
          ...(manage
            ? [
                ...(open
                  ? [
                      {
                        label: "Record the decision",
                        icon: Scale,
                        onSelect: () => setDialog("decision"),
                      },
                    ]
                  : [
                      {
                        label: "Add a note",
                        icon: CalendarPlus,
                        onSelect: () => setDialog("step"),
                      },
                    ]),
                ...(open
                  ? [{ label: "Change", icon: Pencil, onSelect: () => setDialog("edit") }]
                  : []),
              ]
            : []),
          ...holdActions({
            subjectType: "document",
            documentType: "consumer_case",
            subject: { id: consumerCase.id, label: consumerCase.referenceNo },
          }),
        ]}
        tabs={[
          {
            value: "steps",
            label: `Steps (${consumerCase.events.length})`,
            content: <CaseSteps consumerCase={consumerCase} reply={reply} />,
          },
          {
            value: "details",
            label: "Complaint",
            content: <CaseDetails consumerCase={consumerCase} />,
          },
          {
            value: "decision",
            label: "Decision and payment",
            content: (
              <CaseDecision
                consumerCase={consumerCase}
                onDecide={manage && open ? () => setDialog("decision") : undefined}
                onPay={payable ? () => setDialog("payment") : undefined}
              />
            ),
          },
        ]}
        timeline={{ entityType: "consumer_case", entityId: consumerCase.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(next) => (next ? undefined : close())}>
        <DialogContent className="sm:max-w-lg">
          {dialog === "step" ? <StepDialog consumerCase={consumerCase} onDone={close} /> : null}
          {dialog === "decision" ? (
            <DecisionDialog consumerCase={consumerCase} onDone={close} />
          ) : null}
          {dialog === "payment" ? (
            <PaymentDialog consumerCase={consumerCase} onDone={close} />
          ) : null}
          {dialog === "edit" ? <EditDialog consumerCase={consumerCase} onDone={close} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

const EVENT_TONES: Readonly<
  Record<ConsumerCaseEventDto["kind"], "neutral" | "info" | "warning" | "success">
> = {
  received: "warning",
  response_submitted: "info",
  hearing_scheduled: "warning",
  hearing_held: "info",
  decision: "success",
  payment: "success",
  note: "neutral",
};

function CaseSteps({
  consumerCase,
  reply,
}: {
  consumerCase: ConsumerCaseDetailDto;
  reply: string | null;
}) {
  return (
    <div className="flex flex-col gap-4">
      {reply ? (
        <Alert tone={consumerCase.replyOverdue ? "destructive" : "warning"} title={reply}>
          Send the written reply to the authority, then record it here as a step.
        </Alert>
      ) : null}
      <ol className="flex flex-col gap-3" aria-label="Steps">
        {consumerCase.events.map((event) => (
          <li key={event.id} className="flex flex-col gap-1 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone={EVENT_TONES[event.kind]}>{CONSUMER_CASE_EVENT_LABELS[event.kind]}</Badge>
              <span className="text-xs text-muted-foreground">{formatDate(event.occurredOn)}</span>
            </div>
            {event.hearingOn ? (
              <p className="text-sm font-medium">Hearing on {formatDate(event.hearingOn)}</p>
            ) : null}
            {event.note ? <p className="text-sm whitespace-pre-line">{event.note}</p> : null}
            {event.fileIds.length > 0 ? <FileLinks fileIds={event.fileIds} /> : null}
            <span className="text-xs text-muted-foreground">
              {event.createdBy.name}, {formatDateTime(event.createdAt)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CaseDetails({ consumerCase }: { consumerCase: ConsumerCaseDetailDto }) {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>The complaint</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm whitespace-pre-line">{consumerCase.allegation}</p>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Fact label="Complainant">{consumerCase.complainantName}</Fact>
            <Fact label="Phone">{consumerCase.complainantPhone ?? "Not given"}</Fact>
            <Fact label="Sections of the Act">{sectionsText(consumerCase.sections)}</Fact>
            <Fact label="Branch">{consumerCase.branch.name}</Fact>
            <Fact label="Customer">
              {consumerCase.customer ? (
                <Link href={`/customers/${consumerCase.customer.id}`} className="hover:underline">
                  {consumerCase.customer.name}
                </Link>
              ) : (
                "—"
              )}
            </Fact>
            <Fact label="Ticket">
              {consumerCase.ticket ? (
                <Link
                  href={`${TICKETS}/${consumerCase.ticket.id}`}
                  className="font-mono hover:underline"
                >
                  {consumerCase.ticket.number}
                </Link>
              ) : (
                "—"
              )}
            </Fact>
            <Fact label="Receipt">
              {consumerCase.sale ? (
                <Link href={`/sales/${consumerCase.sale.id}`} className="font-mono hover:underline">
                  {consumerCase.sale.number}
                </Link>
              ) : (
                "—"
              )}
            </Fact>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Papers with the notice</CardTitle>
        </CardHeader>
        <CardContent>
          <FileLinks fileIds={consumerCase.fileIds} />
        </CardContent>
      </Card>
    </div>
  );
}

function CaseDecision({
  consumerCase,
  onDecide,
  onPay,
}: {
  consumerCase: ConsumerCaseDetailDto;
  onDecide?: () => void;
  onPay?: () => void;
}) {
  if (!consumerCase.decidedOn)
    return (
      <EmptyState
        icon={Scale}
        title="Not decided yet"
        description="Record the decision once the authority or court gives it: settled, fined, dismissed or withdrawn."
        action={
          onDecide ? (
            <Button variant="outline" onClick={onDecide}>
              <Scale aria-hidden />
              Record the decision
            </Button>
          ) : undefined
        }
      />
    );
  const due = amountDue(consumerCase);
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>
            {CONSUMER_CASE_STATUS_LABELS[consumerCase.status]} on{" "}
            {formatDate(consumerCase.decidedOn)}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {consumerCase.decisionNote ? (
            <p className="text-sm whitespace-pre-line">{consumerCase.decisionNote}</p>
          ) : null}
          <dl className="grid gap-4 sm:grid-cols-3">
            <Fact label="Fine">
              {consumerCase.finePaisa !== null ? (
                <Money value={paisa(consumerCase.finePaisa)} />
              ) : (
                "None"
              )}
            </Fact>
            <Fact label="Complainant's share of the fine">
              {consumerCase.complainantSharePaisa !== null ? (
                <Money value={paisa(consumerCase.complainantSharePaisa)} />
              ) : (
                "None"
              )}
            </Fact>
            <Fact label="Compensation">
              {consumerCase.compensationPaisa !== null ? (
                <Money value={paisa(consumerCase.compensationPaisa)} />
              ) : (
                "None"
              )}
            </Fact>
          </dl>
        </CardContent>
      </Card>
      {due > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Payment</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {consumerCase.paidOn ? (
              <dl className="grid gap-4 sm:grid-cols-3">
                <Fact label="Paid on">{formatDate(consumerCase.paidOn)}</Fact>
                <Fact label="Challan or receipt">{consumerCase.paymentReference ?? "—"}</Fact>
                <Fact label="Booked as">
                  {consumerCase.expenseId ? (
                    <Link href={`/expenses/${consumerCase.expenseId}`} className="hover:underline">
                      The expense
                    </Link>
                  ) : (
                    "Not linked to an expense"
                  )}
                </Fact>
              </dl>
            ) : (
              <>
                <p className="text-sm">
                  <Money value={due} /> to pay. Book the fine or compensation as an expense, then
                  record the challan or receipt here.
                </p>
                {onPay ? (
                  <div>
                    <Button variant="outline" onClick={onPay}>
                      <Receipt aria-hidden />
                      Record payment
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

// Dialogs -----------------------------------------------------------------------------------------

const STEP_LABELS: Readonly<Record<StepKind, string>> = {
  response_submitted: CONSUMER_CASE_EVENT_LABELS.response_submitted,
  hearing_scheduled: CONSUMER_CASE_EVENT_LABELS.hearing_scheduled,
  hearing_held: CONSUMER_CASE_EVENT_LABELS.hearing_held,
  note: CONSUMER_CASE_EVENT_LABELS.note,
};

function StepDialog({
  consumerCase,
  onDone,
}: {
  consumerCase: ConsumerCaseDetailDto;
  onDone: () => void;
}) {
  const mutation = useServiceMutation<ConsumerCaseDetailDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<StepForm>(() => emptyStep(consumerCase, today()));
  const [tried, setTried] = useState(false);
  const problems = tried ? stepProblems(form, today()) : {};
  const set = (patch: Partial<StepForm>) => setForm((current) => ({ ...current, ...patch }));
  const kinds = consumerCase.decidedOn ? (["note"] as const) : MANUAL_CONSUMER_CASE_EVENTS;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(stepProblems(form, today())).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/consumer-cases/${consumerCase.id}/events`,
            body: stepBody(id, form),
          },
          {
            onSuccess: () => {
              toast.success(`${STEP_LABELS[form.kind]} recorded`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{consumerCase.decidedOn ? "Add a note" : "Add a step"}</DialogTitle>
        <DialogDescription>
          Case {consumerCase.referenceNo}. Steps are kept as recorded; add a note to correct one.
        </DialogDescription>
      </DialogHeader>
      <Field id="step-kind" label="Step" required>
        <SelectControl
          id="step-kind"
          value={form.kind}
          onChange={(next) => set({ kind: next as StepKind })}
          options={kinds.map((kind) => ({ value: kind, label: STEP_LABELS[kind] }))}
          placeholder="Choose"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="step-date" label="Date" required error={problems.occurredOn}>
          <Input
            id="step-date"
            type="date"
            value={form.occurredOn}
            max={today()}
            onChange={(event) => set({ occurredOn: event.target.value })}
            aria-invalid={Boolean(problems.occurredOn)}
          />
        </Field>
        {form.kind === "hearing_scheduled" ? (
          <Field id="step-hearing" label="Hearing on" required error={problems.hearingOn}>
            <Input
              id="step-hearing"
              type="date"
              value={form.hearingOn}
              onChange={(event) => set({ hearingOn: event.target.value })}
              aria-invalid={Boolean(problems.hearingOn)}
            />
          </Field>
        ) : null}
      </div>
      <Field id="step-note" label="What happened" required error={problems.note}>
        <Textarea
          id="step-note"
          rows={3}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save the step"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DecisionDialog({
  consumerCase,
  onDone,
}: {
  consumerCase: ConsumerCaseDetailDto;
  onDone: () => void;
}) {
  const mutation = useServiceMutation<ConsumerCaseDetailDto>();
  const [form, setForm] = useState<DecisionForm>(() => emptyDecision(today()));
  const [tried, setTried] = useState(false);
  const problems = tried ? decisionProblems(form, today()) : {};
  const set = (patch: Partial<DecisionForm>) => setForm((current) => ({ ...current, ...patch }));
  const fined = form.outcome === "penalised";
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(decisionProblems(form, today())).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/consumer-cases/${consumerCase.id}/decision`,
            body: decisionBody(form),
          },
          {
            onSuccess: () => {
              toast.success("Decision recorded");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record the decision</DialogTitle>
        <DialogDescription>
          Case {consumerCase.referenceNo}. The decision closes the case; only notes can be added
          after it.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="decision-outcome" label="How it ended" required error={problems.outcome}>
          <SelectControl
            id="decision-outcome"
            value={form.outcome}
            onChange={(next) => set({ outcome: next as ConsumerCaseOutcome })}
            options={options(CONSUMER_CASE_OUTCOMES, OUTCOME_LABELS)}
            placeholder="Choose"
            invalid={Boolean(problems.outcome)}
          />
        </Field>
        <Field id="decision-date" label="Decided on" required error={problems.decidedOn}>
          <Input
            id="decision-date"
            type="date"
            value={form.decidedOn}
            max={today()}
            onChange={(event) => set({ decidedOn: event.target.value })}
            aria-invalid={Boolean(problems.decidedOn)}
          />
        </Field>
      </div>
      {fined ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="decision-fine" label="Fine" required error={problems.finePaisa}>
            <MoneyInput
              id="decision-fine"
              value={form.finePaisa === null ? null : paisa(form.finePaisa)}
              onChange={(finePaisa) => set({ finePaisa })}
              aria-invalid={Boolean(problems.finePaisa)}
            />
          </Field>
          <Field
            id="decision-share"
            label="Complainant's share"
            hint="The law gives the complainant a quarter of the fine."
            error={problems.complainantSharePaisa}
          >
            <MoneyInput
              id="decision-share"
              value={form.complainantSharePaisa === null ? null : paisa(form.complainantSharePaisa)}
              onChange={(complainantSharePaisa) => set({ complainantSharePaisa })}
              aria-invalid={Boolean(problems.complainantSharePaisa)}
            />
          </Field>
          {form.finePaisa !== null && form.finePaisa > 0 ? (
            <div className="sm:col-span-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  set({ complainantSharePaisa: complainantShare(form.finePaisa ?? 0) })
                }
              >
                Use a quarter: <Money value={complainantShare(form.finePaisa)} />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {hasCompensation(form.outcome) ? (
        <Field
          id="decision-compensation"
          label="Compensation"
          hint="Agreed with or ordered for the complainant."
        >
          <MoneyInput
            id="decision-compensation"
            value={form.compensationPaisa === null ? null : paisa(form.compensationPaisa)}
            onChange={(compensationPaisa) => set({ compensationPaisa })}
          />
        </Field>
      ) : null}
      <Field id="decision-note" label="What was decided" required error={problems.note}>
        <Textarea
          id="decision-note"
          rows={3}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Record the decision"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function PaymentDialog({
  consumerCase,
  onDone,
}: {
  consumerCase: ConsumerCaseDetailDto;
  onDone: () => void;
}) {
  const mutation = useServiceMutation<ConsumerCaseDetailDto>();
  const [form, setForm] = useState<PaymentForm>(() => emptyPayment(today()));
  const [tried, setTried] = useState(false);
  const problems = tried ? paymentProblems(form, today()) : {};
  const set = (patch: Partial<PaymentForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(paymentProblems(form, today())).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/consumer-cases/${consumerCase.id}/payment`,
            body: paymentBody(form),
          },
          {
            onSuccess: () => {
              toast.success("Payment recorded");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record payment</DialogTitle>
        <DialogDescription>
          <Money value={amountDue(consumerCase)} /> for case {consumerCase.referenceNo}. The money
          itself is booked as an expense; link it here.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="payment-date" label="Paid on" required error={problems.paidOn}>
          <Input
            id="payment-date"
            type="date"
            value={form.paidOn}
            max={today()}
            onChange={(event) => set({ paidOn: event.target.value })}
            aria-invalid={Boolean(problems.paidOn)}
          />
        </Field>
        <Field
          id="payment-reference"
          label="Challan or receipt"
          required
          error={problems.reference}
        >
          <Input
            id="payment-reference"
            value={form.reference}
            onChange={(event) => set({ reference: event.target.value })}
            aria-invalid={Boolean(problems.reference)}
          />
        </Field>
      </div>
      <Field id="payment-expense" label="Booked as expense" hint="Same branch as the case.">
        <RefPicker
          id="payment-expense"
          kind="expense"
          value={form.expense}
          onChange={(expense: Ref | null) => set({ expense })}
        />
      </Field>
      <Field id="payment-note" label="Note" error={problems.note}>
        <Textarea
          id="payment-note"
          rows={2}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Record payment"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function EditDialog({
  consumerCase,
  onDone,
}: {
  consumerCase: ConsumerCaseDetailDto;
  onDone: () => void;
}) {
  const { can } = useSession();
  const mutation = useServiceMutation<ConsumerCaseDetailDto>();
  const [form, setForm] = useState<CaseEditForm>(() => editFormOf(consumerCase));
  const [tried, setTried] = useState(false);
  const problems = tried ? editProblems(form, consumerCase) : {};
  const set = (patch: Partial<CaseEditForm>) => setForm((current) => ({ ...current, ...patch }));
  const body = editBody(consumerCase, form);
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(editProblems(form, consumerCase)).length > 0) return;
        if (!body) {
          onDone();
          return;
        }
        mutation.mutate(
          { method: "patch", path: `/consumer-cases/${consumerCase.id}`, body },
          {
            onSuccess: () => {
              toast.success("Case changed");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change case {consumerCase.referenceNo}</DialogTitle>
        <DialogDescription>The authority, number and notice date stay as logged.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="edit-respond-by" label="Reply by" error={problems.respondBy}>
          <Input
            id="edit-respond-by"
            type="date"
            value={form.respondBy}
            min={consumerCase.receivedOn}
            onChange={(event) => set({ respondBy: event.target.value })}
            aria-invalid={Boolean(problems.respondBy)}
          />
        </Field>
        <Field id="edit-phone" label="Complainant's phone" error={problems.complainantPhone}>
          <Input
            id="edit-phone"
            type="tel"
            inputMode="tel"
            value={form.complainantPhone}
            onChange={(event) => set({ complainantPhone: event.target.value })}
            aria-invalid={Boolean(problems.complainantPhone)}
          />
        </Field>
      </div>
      {canFindPeople(can) ? (
        <Field id="edit-owner" label="Handled by">
          <PersonPicker
            id="edit-owner"
            value={form.assignedTo ? { id: form.assignedTo.id, name: form.assignedTo.label } : null}
            onChange={(person) =>
              set({ assignedTo: person ? { id: person.id, label: person.name } : null })
            }
          />
        </Field>
      ) : null}
      <Field id="edit-allegation" label="What it alleges" required error={problems.allegation}>
        <Textarea
          id="edit-allegation"
          rows={3}
          value={form.allegation}
          onChange={(event) => set({ allegation: event.target.value })}
          aria-invalid={Boolean(problems.allegation)}
        />
      </Field>
      <Field id="edit-sections" label="Sections of the Act" error={problems.sections}>
        <Input
          id="edit-sections"
          value={form.sections}
          onChange={(event) => set({ sections: event.target.value })}
          aria-invalid={Boolean(problems.sections)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="edit-customer" label="Customer">
          <RefPicker
            id="edit-customer"
            kind="customer"
            value={form.customer}
            onChange={(customer) => set({ customer })}
          />
        </Field>
        <Field id="edit-ticket" label="Ticket">
          <RefPicker
            id="edit-ticket"
            kind="ticket"
            value={form.ticket}
            onChange={(ticket) => set({ ticket })}
          />
        </Field>
        <Field id="edit-sale" label="Receipt">
          <RefPicker
            id="edit-sale"
            kind="sale"
            value={form.sale}
            onChange={(sale) => set({ sale })}
          />
        </Field>
      </div>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save the changes"}
        </Button>
      </DialogFooter>
    </form>
  );
}
