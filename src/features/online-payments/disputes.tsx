"use client";

import {
  formatTakaPlain,
  paisa,
  PAYMENT_DISPUTE_REASON_LABELS,
  PAYMENT_DISPUTE_REASONS,
  PAYMENT_DISPUTE_STATUS_LABELS,
  PAYMENT_DISPUTE_STATUSES,
  PAYMENT_INTENT_PROVIDER_LABELS,
  PAYMENT_INTENT_PROVIDERS,
  uuidv7,
  type PaymentDisputeDto,
  type PaymentDisputeStatus,
  type PaymentIntentDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FileText, Gavel, MessageSquareReply, ShieldAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Choices } from "@/components/form/choices";
import { describedBy, Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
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
import { errorMessage, fieldErrorsOf, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { onlinePaymentKeys, useDispute, useOnlinePaymentMutation } from "./api";
import {
  deadlineText,
  disputeMax,
  DISPUTE_STATUS_TONES,
  emptyDispute,
  emptyResolve,
  isLive,
  openDisputeBody,
  openDisputeProblems,
  resolveBody,
  resolveProblems,
  respondBody,
  respondProblems,
  withEvidence,
  type OpenDisputeForm,
  type OpenDisputeProblems,
  type ResolveForm,
  type ResolveProblems,
  type RespondForm,
} from "./dispute-model";
import { dhakaToday } from "./model";
import { DetailList } from "./shared-ui";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const ROOT = "/payments/online";
const DISPUTES = `${ROOT}/disputes`;
const NOTE_MAX = 1000;
const CASE_MAX = 60;

export function DisputeStatus({ status }: { status: PaymentDisputeStatus }) {
  return <Badge tone={DISPUTE_STATUS_TONES[status]}>{PAYMENT_DISPUTE_STATUS_LABELS[status]}</Badge>;
}

/** The deadline, in red once it has passed while the dispute is still live. */
function Deadline({ dispute }: { dispute: PaymentDisputeDto }) {
  return (
    <span className={dispute.overdue ? "text-destructive-strong" : "text-muted-foreground"}>
      {deadlineText(dispute, dhakaToday(), formatDate)}
    </span>
  );
}

const firstProblem = (failure: unknown) =>
  Object.values(fieldErrorsOf(failure))[0] ?? errorMessage(failure);

// The list ----------------------------------------------------------------------------------------

/** PAY-11: chargebacks the acquirer or a gateway raised, soonest deadline first. */
export function DisputesList() {
  const router = useRouter();
  const branches = useAllBranches();
  const screen = useListScreen<PaymentDisputeDto>({
    screen: "online-payments.disputes",
    path: "/online-payments/disputes",
    queryKey: (query) => [...onlinePaymentKeys.disputes, "list", query],
    sort: "respondBy",
    filters: { status: "", provider: "", branchId: "", overdue: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<PaymentDisputeDto>[] = [
    {
      id: "case",
      header: "Case",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-mono whitespace-nowrap">{row.original.caseReference}</span>
          <span className="text-xs text-muted-foreground">
            {PAYMENT_INTENT_PROVIDER_LABELS[row.original.provider]} ·{" "}
            {row.original.payment.reference}
          </span>
        </span>
      ),
      meta: { label: "Case", csv: (dispute) => dispute.caseReference },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <DisputeStatus status={row.original.status} />,
      meta: { label: "Status", csv: (dispute) => PAYMENT_DISPUTE_STATUS_LABELS[dispute.status] },
    },
    {
      id: "reason",
      header: "Payer says",
      cell: ({ row }) => PAYMENT_DISPUTE_REASON_LABELS[row.original.reason],
      meta: {
        label: "Payer says",
        lowPriority: true,
        csv: (dispute) => PAYMENT_DISPUTE_REASON_LABELS[dispute.reason],
      },
    },
    {
      id: "respondBy",
      header: "Deadline",
      cell: ({ row }) => <Deadline dispute={row.original} />,
      meta: { label: "Deadline", sortField: "respondBy", csv: (dispute) => dispute.respondBy },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.code,
      meta: { label: "Branch", lowPriority: true, csv: (dispute) => dispute.branch.code },
    },
    {
      id: "amount",
      header: "Disputed",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: {
        label: "Disputed",
        align: "right",
        sortField: "amountPaisa",
        csv: (dispute) => formatTakaPlain(paisa(dispute.amountPaisa)),
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Payment disputes"
        description="Chargebacks the acquirer or a gateway raised against a paid payment. Answer before the deadline; a lost dispute is booked as a loss and the acquirer's debit clears it in a later settlement."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(dispute) => dispute.id}
        caption="Payment disputes"
        exportName="payment-disputes"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Case number",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...PAYMENT_DISPUTE_STATUSES.map((status) => ({
                    value: status,
                    label: PAYMENT_DISPUTE_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
              {
                key: "overdue",
                label: "Deadline",
                value: state.filters.overdue || ANY,
                options: [
                  { value: ANY, label: "Any deadline" },
                  { value: "true", label: "Past the deadline" },
                ],
                onChange: (value) => update({ overdue: fromAny(value) }),
              },
              {
                key: "provider",
                label: "Through",
                value: state.filters.provider || ANY,
                options: [
                  { value: ANY, label: "Any gateway" },
                  ...PAYMENT_INTENT_PROVIDERS.map((provider) => ({
                    value: provider,
                    label: PAYMENT_INTENT_PROVIDER_LABELS[provider],
                  })),
                ],
                onChange: (value) => update({ provider: fromAny(value) }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId || ANY,
                options: [
                  { value: ANY, label: "Any branch" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (value) => update({ branchId: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(dispute) => router.push(`${DISPUTES}/${dispute.id}`)}
        renderCard={(dispute) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-mono">{dispute.caseReference}</span>
              <DisputeStatus status={dispute.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {PAYMENT_INTENT_PROVIDER_LABELS[dispute.provider]} · {dispute.branch.code}
              </span>
              <Money value={paisa(dispute.amountPaisa)} />
            </span>
            <span className="text-xs">
              <Deadline dispute={dispute} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldAlert}
            title={screen.filtered ? "No disputes match" : "No disputes"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record a dispute from the payment it is about when the acquirer sends a chargeback notice."
            }
          />
        }
      />
    </>
  );
}

// Recording a dispute -----------------------------------------------------------------------------

/** From a paid payment's page: the acquirer's notice, typed in. */
export function OpenDisputeDialog({
  intent,
  onClose,
}: {
  intent: PaymentIntentDto;
  onClose: () => void;
}) {
  const router = useRouter();
  const mutation = useOnlinePaymentMutation<PaymentDisputeDto>();
  const today = dhakaToday();
  const max = disputeMax(intent);
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<OpenDisputeForm>(() => emptyDispute(max, today));
  const [problems, setProblems] = useState<OpenDisputeProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<OpenDisputeForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = openDisputeProblems(form, max, today);
            setProblems(found);
            setFailure(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              { path: "/online-payments/disputes", body: openDisputeBody(form, id, intent.id) },
              {
                onSuccess: (dispute) => {
                  toast.success("Dispute recorded. Accounts are told.");
                  onClose();
                  router.push(`${DISPUTES}/${dispute.id}`);
                },
                onError: (error) => setFailure(firstProblem(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Record a dispute on {intent.reference}</DialogTitle>
            <DialogDescription>
              Type in the acquirer&apos;s chargeback notice. While it is open, the disputed amount
              cannot also be refunded. Up to <Money value={max} /> of this payment is not refunded.
            </DialogDescription>
          </DialogHeader>
          <Field id="pd-case" label="Case number" required error={problems.caseReference}>
            <Input
              {...describedBy("pd-case", problems.caseReference)}
              value={form.caseReference}
              maxLength={CASE_MAX}
              autoComplete="off"
              onChange={(event) => set({ caseReference: event.target.value })}
            />
          </Field>
          <Field id="pd-reason" label="The payer says" required error={problems.reason}>
            <SelectControl
              id="pd-reason"
              value={form.reason}
              onChange={(reason) => set({ reason: reason as OpenDisputeForm["reason"] })}
              placeholder="Choose the reason"
              invalid={Boolean(problems.reason)}
              options={PAYMENT_DISPUTE_REASONS.map((reason) => ({
                value: reason,
                label: PAYMENT_DISPUTE_REASON_LABELS[reason],
              }))}
            />
          </Field>
          <Field id="pd-amount" label="Disputed amount" required error={problems.amountPaisa}>
            <MoneyInput
              {...describedBy("pd-amount", problems.amountPaisa)}
              value={form.amountPaisa}
              onChange={(amountPaisa) => set({ amountPaisa })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pd-opened" label="Opened on" required error={problems.openedOn}>
              <Input
                {...describedBy("pd-opened", problems.openedOn)}
                type="date"
                value={form.openedOn}
                max={today}
                onChange={(event) => set({ openedOn: event.target.value })}
              />
            </Field>
            <Field id="pd-respond-by" label="Answer by" required error={problems.respondBy}>
              <Input
                {...describedBy("pd-respond-by", problems.respondBy)}
                type="date"
                value={form.respondBy}
                min={form.openedOn}
                onChange={(event) => set({ respondBy: event.target.value })}
              />
            </Field>
          </div>
          <Field id="pd-note" label="Note">
            <Textarea
              id="pd-note"
              value={form.note}
              maxLength={NOTE_MAX}
              rows={2}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Record dispute
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Answering ---------------------------------------------------------------------------------------

function RespondDialog({ dispute, onClose }: { dispute: PaymentDisputeDto; onClose: () => void }) {
  const mutation = useOnlinePaymentMutation<PaymentDisputeDto>();
  const [form, setForm] = useState<RespondForm>(() => ({
    response: dispute.response ?? "",
    evidence: dispute.evidence.map((file) => ({ id: file.id, name: file.name })),
  }));
  const [problems, setProblems] = useState<{ response?: string; evidence?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = respondProblems(form);
            setProblems(found);
            setFailure(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              {
                path: `/online-payments/disputes/${dispute.id}/respond`,
                body: respondBody(form),
              },
              {
                onSuccess: () => {
                  toast.success("Answer saved");
                  onClose();
                },
                onError: (error) => setFailure(firstProblem(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Answer case {dispute.caseReference}</DialogTitle>
            <DialogDescription>
              Write what you sent the acquirer and attach the evidence: the receipt, delivery proof,
              CCTV stills. You can answer again until the dispute is closed.
            </DialogDescription>
          </DialogHeader>
          <Field id="pd-response" label="Your answer" required error={problems.response}>
            <Textarea
              {...describedBy("pd-response", problems.response)}
              value={form.response}
              maxLength={NOTE_MAX}
              rows={4}
              onChange={(event) => setForm({ ...form, response: event.target.value })}
            />
          </Field>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Evidence</legend>
            {form.evidence.length > 0 ? (
              <ul className="flex flex-col gap-1" aria-label="Evidence files">
                {form.evidence.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{file.name}</span>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${file.name}`}
                      onClick={() =>
                        setForm({
                          ...form,
                          evidence: form.evidence.filter((known) => known.id !== file.id),
                        })
                      }
                    >
                      <X aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <ImageUploadButton
              purpose="dispute_evidence"
              onUploaded={(file) =>
                setForm((current) => ({
                  ...current,
                  evidence: withEvidence(current.evidence, {
                    id: file.id,
                    name: file.originalName ?? "Evidence",
                  }),
                }))
              }
            >
              Attach a file
            </ImageUploadButton>
            {problems.evidence ? (
              <p className="text-sm text-destructive-strong">{problems.evidence}</p>
            ) : null}
          </fieldset>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Save the answer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// The outcome -------------------------------------------------------------------------------------

function ResolveDialog({ dispute, onClose }: { dispute: PaymentDisputeDto; onClose: () => void }) {
  const mutation = useOnlinePaymentMutation<PaymentDisputeDto>();
  const [form, setForm] = useState<ResolveForm>(() => emptyResolve(dispute.amountPaisa));
  const [problems, setProblems] = useState<ResolveProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<ResolveForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = resolveProblems(form, dispute.amountPaisa);
            setProblems(found);
            setFailure(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              {
                path: `/online-payments/disputes/${dispute.id}/resolve`,
                body: resolveBody(form),
              },
              {
                onSuccess: (closed) => {
                  toast.success(
                    closed.status === "lost"
                      ? "Dispute lost. The loss is booked."
                      : "Dispute won. Nothing is booked.",
                  );
                  onClose();
                },
                onError: (error) => setFailure(firstProblem(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Record the outcome of {dispute.caseReference}</DialogTitle>
            <DialogDescription>
              Lost: what the acquirer takes back is booked as a dispute loss against the{" "}
              {PAYMENT_INTENT_PROVIDER_LABELS[dispute.provider]} receipts account. This cannot be
              undone.
            </DialogDescription>
          </DialogHeader>
          <div {...describedBy("pd-outcome", problems.outcome)} role="group">
            <Choices
              name="pd-outcome"
              legend="The acquirer decided"
              value={form.outcome}
              columns="sm:grid-cols-2"
              options={[
                { value: "won", label: "Won", note: "The payer's claim was turned down." },
                { value: "lost", label: "Lost", note: "The acquirer takes the money back." },
              ]}
              onChange={(outcome) => set({ outcome })}
            />
            {problems.outcome ? (
              <p id="pd-outcome-error" className="mt-1 text-sm text-destructive-strong">
                {problems.outcome}
              </p>
            ) : null}
          </div>
          {form.outcome === "lost" ? (
            <Field id="pd-lost" label="Taken back" required error={problems.lostPaisa}>
              <MoneyInput
                {...describedBy("pd-lost", problems.lostPaisa)}
                value={form.lostPaisa}
                onChange={(lostPaisa) => set({ lostPaisa })}
              />
            </Field>
          ) : null}
          <Field id="pd-resolution" label="What the acquirer said" required error={problems.note}>
            <Textarea
              {...describedBy("pd-resolution", problems.note)}
              value={form.note}
              maxLength={NOTE_MAX}
              rows={2}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Record outcome
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// The page ----------------------------------------------------------------------------------------

function DisputeDetails({ dispute }: { dispute: PaymentDisputeDto }) {
  return (
    <DetailList
      rows={[
        {
          label: "Payment",
          value: (
            <Link
              href={`${ROOT}/intents/${dispute.payment.intentId}`}
              className="font-mono hover:underline"
            >
              {dispute.payment.reference}
            </Link>
          ),
        },
        { label: "Paid", value: <Money value={paisa(dispute.payment.amountPaisa)} /> },
        ...(dispute.payment.transactionId
          ? [{ label: "Transaction", value: dispute.payment.transactionId }]
          : []),
        ...(dispute.payment.paidAt
          ? [{ label: "Paid at", value: formatDateTime(dispute.payment.paidAt) }]
          : []),
        { label: "Branch", value: `${dispute.branch.code} · ${dispute.branch.name}` },
        { label: "The payer says", value: PAYMENT_DISPUTE_REASON_LABELS[dispute.reason] },
        { label: "Opened", value: formatDate(dispute.openedOn) },
        { label: "Deadline", value: <Deadline dispute={dispute} /> },
        ...(dispute.note ? [{ label: "Note", value: dispute.note }] : []),
        {
          label: "Recorded by",
          value: `${dispute.createdBy.name} · ${formatDateTime(dispute.createdAt)}`,
        },
        ...(dispute.lostPaisa !== null
          ? [{ label: "Taken back", value: <Money value={paisa(dispute.lostPaisa)} /> }]
          : []),
        ...(dispute.resolutionNote ? [{ label: "Outcome", value: dispute.resolutionNote }] : []),
        ...(dispute.resolvedBy && dispute.resolvedAt
          ? [
              {
                label: "Closed by",
                value: `${dispute.resolvedBy.name} · ${formatDateTime(dispute.resolvedAt)}`,
              },
            ]
          : []),
        ...(dispute.journalEntryId
          ? [
              {
                label: "Journal entry",
                value: (
                  <Link
                    href={`/accounting/journals/${dispute.journalEntryId}`}
                    className="hover:underline"
                  >
                    Open the loss entry
                  </Link>
                ),
              },
            ]
          : []),
        ...(dispute.settlementId
          ? [
              {
                label: "Settled",
                value: (
                  <Link
                    href={`${ROOT}/settlements/${dispute.settlementId}`}
                    className="hover:underline"
                  >
                    The settlement that took it back
                  </Link>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

function DisputeAnswer({ dispute }: { dispute: PaymentDisputeDto }) {
  if (!dispute.response)
    return (
      <EmptyState
        icon={MessageSquareReply}
        title="Not answered yet"
        description="Answer before the deadline, with the evidence the acquirer asks for."
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <DetailList
        rows={[
          {
            label: "Answer",
            value: <span className="whitespace-pre-line">{dispute.response}</span>,
          },
          ...(dispute.respondedBy && dispute.respondedAt
            ? [
                {
                  label: "Answered by",
                  value: `${dispute.respondedBy.name} · ${formatDateTime(dispute.respondedAt)}`,
                },
              ]
            : []),
        ]}
      />
      {dispute.evidence.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label="Evidence">
          {dispute.evidence.map((file) => (
            <li key={file.id}>
              <a
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted"
              >
                <FileText aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{file.name}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No evidence attached.</p>
      )}
    </div>
  );
}

/** One dispute: its payment, the answer, and the outcome. */
export function DisputePage({ id }: { id: string }) {
  const { can } = useSession();
  const query = useDispute(id);
  const [answering, setAnswering] = useState(false);
  const [resolving, setResolving] = useState(false);
  const crumbs = [
    { label: "Online payments", href: ROOT },
    { label: "Disputes", href: DISPUTES },
  ];
  if (!query.data)
    return (
      <>
        <PageHeader title="Payment dispute" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const dispute = query.data;
  const editable = can("payment_gateway.dispute") && isLive(dispute.status);
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{dispute.caseReference}</span>}
        breadcrumbs={[...crumbs, { label: dispute.caseReference }]}
        status={<DisputeStatus status={dispute.status} />}
        facts={[
          { label: "Through", value: PAYMENT_INTENT_PROVIDER_LABELS[dispute.provider] },
          { label: "Disputed", value: <Money value={paisa(dispute.amountPaisa)} /> },
          { label: "Payment", value: dispute.payment.reference },
          { label: "Deadline", value: formatDate(dispute.respondBy) },
        ]}
        primaryAction={
          editable ? (
            <Button onClick={() => setAnswering(true)}>
              <MessageSquareReply aria-hidden />
              {dispute.response ? "Answer again" : "Answer"}
            </Button>
          ) : undefined
        }
        actions={
          editable
            ? [{ label: "Record the outcome", icon: Gavel, onSelect: () => setResolving(true) }]
            : []
        }
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                {dispute.overdue ? (
                  <Alert tone="destructive" title="Past the deadline">
                    The acquirer&apos;s deadline has passed. Answer now or record the outcome.
                  </Alert>
                ) : null}
                <DisputeDetails dispute={dispute} />
              </div>
            ),
          },
          {
            value: "answer",
            label: `Answer (${dispute.evidence.length} file${dispute.evidence.length === 1 ? "" : "s"})`,
            content: <DisputeAnswer dispute={dispute} />,
          },
        ]}
        timeline={{ entityType: "payment_dispute", entityId: dispute.id }}
      />
      {answering ? <RespondDialog dispute={dispute} onClose={() => setAnswering(false)} /> : null}
      {resolving ? <ResolveDialog dispute={dispute} onClose={() => setResolving(false)} /> : null}
    </>
  );
}

// On the payment ------------------------------------------------------------------------------

const PAYMENT_DISPUTES_MAX = 100;

/** PAY-11: the disputes raised on one payment, on its page. */
export function DisputesOfIntent({ intentId }: { intentId: string }) {
  const query = useQuery({
    queryKey: [...onlinePaymentKeys.disputes, "of-intent", intentId],
    queryFn: () =>
      api.get<PaymentDisputeDto[]>("/online-payments/disputes", {
        query: { intentId, pageSize: PAYMENT_DISPUTES_MAX, sort: "-openedOn" },
      }),
  });
  if (query.isPending) return <PageSkeleton rows={2} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.length === 0)
    return (
      <EmptyState
        icon={ShieldAlert}
        title="No disputes"
        description="Chargebacks the acquirer or the gateway raise on this payment show here."
      />
    );
  return (
    <ul className="flex flex-col divide-y rounded-lg border" aria-label="Disputes">
      {query.data.map((dispute) => (
        <li key={dispute.id}>
          <Link
            href={`${DISPUTES}/${dispute.id}`}
            className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-accent"
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-mono text-sm font-medium break-all">
                {dispute.caseReference}
              </span>
              <span className="text-xs">
                {PAYMENT_DISPUTE_REASON_LABELS[dispute.reason]} · <Deadline dispute={dispute} />
              </span>
            </span>
            <span className="flex items-center gap-2">
              <DisputeStatus status={dispute.status} />
              <Money value={paisa(dispute.amountPaisa)} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
