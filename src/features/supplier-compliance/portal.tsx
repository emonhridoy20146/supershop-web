"use client";

import {
  businessDateOf,
  COMPLIANCE_ITEM_LABELS,
  COMPLIANCE_ITEMS,
  DEDUCTION_CATEGORIES,
  DEDUCTION_CATEGORY_LABELS,
  formatPercentBp,
  paisa,
  uuidv7,
  WITHHOLDING_TYPES,
  type ComplianceProfileDto,
  type ComplianceRequestDto,
  type Paisa,
  type PortalCertificateDto,
  type PortalClaimDto,
  type PortalDeductionsDto,
  type SupplierClaimType,
  type SupplierDocumentDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Check,
  Download,
  FileBadge2,
  FileUp,
  Pencil,
  Receipt,
  Scale,
  Undo2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { DocumentForm } from "@/features/procurement/collaboration";
import { DOCUMENT_TYPE_LABELS } from "@/features/procurement/collaboration-model";
import { CLAIM_TYPE_LABELS } from "@/features/procurement/trade-model";
import { WITHHOLDING_SHORT, WITHHOLDING_TYPE_LABELS } from "@/features/finance/withholding-model";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { lastDays, NO_BRANCH, portalKeys, usePortalList } from "@/features/supplier-portal/api";
import { DateFilter, PortalList, Title } from "@/features/supplier-portal/pages";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import { ChangesTable, ComplianceItems, RequestStatusBadge } from "./components";
import {
  categoriesWithAmounts,
  changesBetween,
  checkChanges,
  CLAIM_STATUS_LABEL,
  COMPLIANCE_FIELDS,
  CHANGE_LABELS,
  valuesOf,
  type ChangeKey,
  type ComplianceValues,
} from "./model";

const claimTypeLabel = (type: string) =>
  type in CLAIM_TYPE_LABELS ? CLAIM_TYPE_LABELS[type as SupplierClaimType] : type;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

// SUP-09 ------------------------------------------------------------------------------------------

/** SUP-09: what the shop deducted from the supplier and why, accruals to come, claims to answer. */
export function PortalDeductions() {
  const [range, setRange] = useState(() => lastDays(90, businessDateOf(new Date())));
  const valid = Boolean(range.from && range.to && range.from <= range.to);
  const deductions = useQuery({
    queryKey: [...portalKeys.all, "deductions", range],
    queryFn: () =>
      api.get<PortalDeductionsDto>("/supplier-portal/deductions", {
        ...NO_BRANCH,
        query: range,
      }),
    enabled: valid,
  });
  return (
    <>
      <Title
        title="Deductions and charges"
        description="What the shop took off your bills — display rent, listing fees, promotion share, rebates, claims and returns — with the reason for each, what is accrued and not yet deducted, and the claims waiting for your answer."
      />
      <PortalClaims />
      <Section id="deductions-title" title="Deducted in these dates">
        <DateFilter from={range.from} to={range.to} onChange={setRange} />
        {!valid ? (
          <p className="text-sm text-muted-foreground">Choose a start and end date.</p>
        ) : deductions.isPending ? (
          <PageSkeleton rows={4} />
        ) : deductions.isError ? (
          <ErrorState error={deductions.error} onRetry={() => void deductions.refetch()} />
        ) : (
          <DeductionsBody data={deductions.data} />
        )}
      </Section>
    </>
  );
}

function DeductionsBody({ data }: { data: PortalDeductionsDto }) {
  const categories = categoriesWithAmounts(DEDUCTION_CATEGORIES, data.totals);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="By category">
        {categories.map((category) => (
          <li key={category} className="flex flex-col gap-1 rounded-lg border bg-card p-3">
            <span className="text-xs text-muted-foreground">
              {DEDUCTION_CATEGORY_LABELS[category]}
            </span>
            <Money value={paisa(data.totals[category])} className="font-semibold" />
          </li>
        ))}
        <li className="flex flex-col gap-1 rounded-lg border bg-muted p-3">
          <span className="text-xs text-muted-foreground">Deducted in all</span>
          <Money value={paisa(data.totalPaisa)} className="font-semibold" />
        </li>
      </ul>
      {data.lines.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="Nothing deducted in these dates"
          description="Debit notes and goods returned to you appear here. Try a longer range."
        />
      ) : (
        <RowsList
          caption="Deductions"
          rows={data.lines}
          rowKey={(line) => `${line.kind}-${line.id}`}
          columns={[
            {
              header: "Document",
              cell: (line) => <span className="font-mono">{line.number}</span>,
            },
            { header: "Date", cell: (line) => formatDate(line.businessDate) },
            { header: "Branch", cell: (line) => line.branch.name },
            { header: "Category", cell: (line) => DEDUCTION_CATEGORY_LABELS[line.category] },
            { header: "Why", cell: (line) => line.description },
            {
              header: "Amount",
              align: "right",
              cell: (line) => <Money value={paisa(line.amountPaisa)} />,
            },
          ]}
          card={(line) => (
            <>
              <span className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{line.number}</span>
                <Money value={paisa(line.amountPaisa)} className="font-semibold" />
              </span>
              <span className="text-sm">{DEDUCTION_CATEGORY_LABELS[line.category]}</span>
              <span className="text-sm text-muted-foreground">
                {formatDate(line.businessDate)} · {line.branch.name} · {line.description}
              </span>
            </>
          )}
        />
      )}
      <Section id="accruals-title" title="Accrued, not yet deducted">
        {data.pendingAccruals.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No fees or rebates are waiting to be deducted.
          </p>
        ) : (
          <RowsList
            caption="Accrued, not yet deducted"
            rows={data.pendingAccruals}
            rowKey={(accrual) => accrual.id}
            columns={[
              { header: "Term", cell: (accrual) => accrual.termName },
              {
                header: "Category",
                cell: (accrual) => DEDUCTION_CATEGORY_LABELS[accrual.category],
              },
              {
                header: "Period",
                cell: (accrual) =>
                  `${formatDate(accrual.periodFrom)} – ${formatDate(accrual.periodTo)}`,
              },
              {
                header: "Accrued",
                align: "right",
                cell: (accrual) => <Money value={paisa(accrual.amountPaisa)} />,
              },
              {
                header: "Still to deduct",
                align: "right",
                cell: (accrual) => <Money value={paisa(accrual.openPaisa)} />,
              },
            ]}
            card={(accrual) => (
              <>
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{accrual.termName}</span>
                  <Money value={paisa(accrual.openPaisa)} className="font-semibold" />
                </span>
                <span className="text-sm text-muted-foreground">
                  {DEDUCTION_CATEGORY_LABELS[accrual.category]} · {formatDate(accrual.periodFrom)} –{" "}
                  {formatDate(accrual.periodTo)}
                </span>
              </>
            )}
          />
        )}
      </Section>
    </>
  );
}

/** A small list shown as a table from 768 px and as cards below. */
function RowsList<T>({
  caption,
  rows,
  rowKey,
  columns,
  card,
}: {
  caption: string;
  rows: readonly T[];
  rowKey: (row: T) => string;
  columns: readonly { header: string; cell: (row: T) => ReactNode; align?: "right" }[];
  card: (row: T) => ReactNode;
}) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {columns.map((column) => (
                <th
                  key={column.header}
                  scope="col"
                  className={`px-4 py-2 font-medium ${column.align === "right" ? "text-right" : ""}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-b last:border-0">
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={`px-4 py-2 ${column.align === "right" ? "text-right tabular-nums" : ""}`}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
            {card(row)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Claims the shop raised against the supplier: accept (perhaps for less) or reject. */
function PortalClaims() {
  const queryClient = useQueryClient();
  const [accepting, setAccepting] = useState<PortalClaimDto | null>(null);
  const [rejecting, setRejecting] = useState<PortalClaimDto | null>(null);
  const claims = useQuery({
    queryKey: [...portalKeys.all, "claims"],
    queryFn: () => api.get<PortalClaimDto[]>("/supplier-portal/claims", NO_BRANCH),
  });
  const reject = useMutation({
    mutationFn: ({ claim, reason }: { claim: PortalClaimDto; reason: string }) =>
      api.post(`/supplier-portal/claims/${claim.id}/reject`, { reason }, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  const ordered = [...(claims.data ?? [])].sort(
    (a, b) => Number(b.status === "raised") - Number(a.status === "raised"),
  );
  return (
    <Section id="claims-title" title="Claims against you">
      {claims.isPending ? (
        <PageSkeleton rows={2} />
      ) : claims.isError ? (
        <ErrorState error={claims.error} onRetry={() => void claims.refetch()} />
      ) : ordered.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No claims. When the shop claims for damaged, expired or short goods or a price difference,
          you answer it here before it is deducted.
        </p>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Claims">
          {ordered.map((claim) => {
            const status = CLAIM_STATUS_LABEL[claim.status];
            return (
              <li key={claim.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono font-medium break-all">{claim.number}</span>
                  <Money value={paisa(claim.amountPaisa)} className="shrink-0 font-semibold" />
                </div>
                <span className="text-sm text-muted-foreground">
                  {claimTypeLabel(claim.type)} · {claim.branch.name} · raised{" "}
                  {formatDate(claim.raisedAt.slice(0, 10))}
                </span>
                <Badge tone={status.tone} className="self-start">
                  {status.label}
                </Badge>
                <p className="text-sm break-words">{claim.description}</p>
                {claim.acceptedPaisa !== null && claim.acceptedPaisa !== claim.amountPaisa ? (
                  <p className="text-sm">
                    You accepted <Money value={paisa(claim.acceptedPaisa)} /> of it.
                  </p>
                ) : null}
                {claim.status === "raised" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setAccepting(claim)}>
                      <Check aria-hidden />
                      Accept
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setRejecting(claim)}>
                      <X aria-hidden />
                      Reject
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog
        open={accepting !== null}
        onOpenChange={(open) => (open ? undefined : setAccepting(null))}
      >
        <DialogContent>
          {accepting ? (
            <AcceptClaimForm claim={accepting} onDone={() => setAccepting(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={rejecting !== null}
        onOpenChange={(open) => (open ? undefined : setRejecting(null))}
        title={`Reject claim ${rejecting?.number ?? ""}?`}
        description="Say why; the shop sees your reason and follows it up with you."
        confirmLabel="Reject"
        destructive
        requireReason
        pending={reject.isPending}
        onConfirm={(reason) => {
          if (!rejecting) return;
          reject.mutate(
            { claim: rejecting, reason },
            {
              onSuccess: () => {
                toast.success(`Claim ${rejecting.number} rejected`);
                setRejecting(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          );
        }}
      />
    </Section>
  );
}

function AcceptClaimForm({ claim, onDone }: { claim: PortalClaimDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState<Paisa | null>(paisa(claim.amountPaisa));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const accept = useMutation({
    mutationFn: (acceptedPaisa: Paisa) =>
      api.post(
        `/supplier-portal/claims/${claim.id}/accept`,
        { acceptedPaisa, note: note.trim() || null },
        NO_BRANCH,
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amountError) return;
        if (amount === null || amount <= 0) return setAmountError("Enter the amount you accept");
        if (amount > claim.amountPaisa)
          return setAmountError("You cannot accept more than was claimed");
        setProblem(null);
        accept.mutate(amount, {
          onSuccess: () => {
            toast.success(`Claim ${claim.number} accepted`);
            onDone();
          },
          onError: (failure) => {
            const field =
              failure instanceof ApiError
                ? failure.fieldErrors.find((issue) => issue.path === "acceptedPaisa")
                : undefined;
            if (field) setAmountError(field.message);
            else setProblem(errorMessage(failure));
          },
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Accept claim {claim.number}</DialogTitle>
        <DialogDescription>
          The shop deducts what you accept from your next payment. Accept less than claimed if only
          part of it is right, and say why.
        </DialogDescription>
      </DialogHeader>
      <p className="text-sm">
        Claimed: <Money value={paisa(claim.amountPaisa)} className="font-medium" /> ·{" "}
        {claimTypeLabel(claim.type)}
      </p>
      <Field id="claim-accepted" label="You accept" required error={amountError ?? undefined}>
        <MoneyInput
          {...describedBy("claim-accepted", amountError ?? undefined)}
          value={amount}
          onChange={(value) => {
            setAmount(value);
            setAmountError(null);
          }}
          onInputError={setAmountError}
        />
      </Field>
      <Field id="claim-note" label="Note" hint="Optional">
        <Textarea
          id="claim-note"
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
        <Button type="submit" disabled={accept.isPending}>
          Accept
        </Button>
      </DialogFooter>
    </form>
  );
}

// SUP-10 ------------------------------------------------------------------------------------------

/** SUP-10: the VDS (Mushak-6.6) and TDS certificates for tax withheld from the supplier. */
export function PortalCertificates() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState("");
  const [range, setRange] = useState({ from: "", to: "" });
  const query = usePortalList<PortalCertificateDto>("certificates", {
    page,
    type: type || undefined,
    from: range.from || undefined,
    to: range.to || undefined,
  });
  const download = (row: PortalCertificateDto) =>
    api
      .download(
        `/supplier-portal/certificates/${row.id}/pdf`,
        `${WITHHOLDING_SHORT[row.type]}-certificate-${row.certificateNo ?? row.businessDate}.pdf`,
        NO_BRANCH,
      )
      .then(({ blob, fileName }) => saveBlob(fileName, blob))
      .catch((failure: unknown) => toast.error(errorMessage(failure)));
  const pdfButton = (row: PortalCertificateDto) => (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void download(row)}
      aria-label={`Certificate ${row.certificateNo ?? formatDate(row.businessDate)} as PDF`}
    >
      <Download aria-hidden />
      PDF
    </Button>
  );
  return (
    <>
      <Title
        title="Tax certificates"
        description="VAT deducted at source (Mushak-6.6) and tax deducted at source on what the shop paid you, for your VAT and income tax returns."
      />
      <div className="flex flex-wrap items-end gap-3">
        <Field id="certificate-type" label="Type" className="w-full sm:w-72">
          <SelectControl
            id="certificate-type"
            value={type}
            onChange={(value) => {
              setType(value);
              setPage(1);
            }}
            placeholder="VDS and TDS"
            noneLabel="VDS and TDS"
            options={WITHHOLDING_TYPES.map((value) => ({
              value,
              label: WITHHOLDING_TYPE_LABELS[value],
            }))}
          />
        </Field>
        <DateFilter
          from={range.from}
          to={range.to}
          onChange={(next) => {
            setRange(next);
            setPage(1);
          }}
        />
      </div>
      <PortalList
        caption="Tax certificates"
        query={query}
        page={page}
        onPage={setPage}
        href={() => null}
        columns={[
          {
            header: "Certificate",
            cell: (row) => <span className="font-mono">{row.certificateNo ?? "—"}</span>,
          },
          { header: "Type", cell: (row) => WITHHOLDING_SHORT[row.type] },
          { header: "Date", cell: (row) => formatDate(row.businessDate) },
          {
            header: "Payment",
            cell: (row) => <span className="font-mono">{row.paymentNumber ?? "—"}</span>,
          },
          { header: "On", align: "right", cell: (row) => <Money value={paisa(row.basePaisa)} /> },
          { header: "Rate", align: "right", cell: (row) => `${formatPercentBp(row.rateBp)}%` },
          {
            header: "Withheld",
            align: "right",
            cell: (row) => <Money value={paisa(row.amountPaisa)} />,
          },
          { header: "Deposited", cell: (row) => <Deposited row={row} /> },
          { header: "File", cell: pdfButton },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="flex flex-col">
                <span className="font-mono font-medium">{row.certificateNo ?? "—"}</span>
                <span className="text-sm text-muted-foreground">
                  {WITHHOLDING_SHORT[row.type]} · {formatDate(row.businessDate)}
                  {row.paymentNumber ? ` · ${row.paymentNumber}` : ""}
                </span>
              </span>
              <Money value={paisa(row.amountPaisa)} className="font-semibold" />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatPercentBp(row.rateBp)}% of <Money value={paisa(row.basePaisa)} />
            </span>
            <span className="text-sm">
              <Deposited row={row} />
            </span>
            <span className="self-start">{pdfButton(row)}</span>
          </>
        )}
        empty={{
          icon: BadgeCheck,
          title: "No certificates",
          description:
            "A certificate appears here for each payment the shop withheld VAT or tax from.",
        }}
      />
    </>
  );
}

function Deposited({ row }: { row: PortalCertificateDto }) {
  if (!row.depositedOn) return <span className="text-muted-foreground">Not yet deposited</span>;
  return (
    <span>
      {formatDate(row.depositedOn)}
      {row.challanNo ? (
        <span className="text-muted-foreground"> · challan {row.challanNo}</span>
      ) : null}
    </span>
  );
}

// SUP-14 ------------------------------------------------------------------------------------------

/** SUP-14: the supplier's registrations and licences, kept current through verified updates. */
export function PortalCompliance() {
  const [editing, setEditing] = useState(false);
  const [withdrawing, setWithdrawing] = useState<ComplianceRequestDto | null>(null);
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: [...portalKeys.all, "compliance"],
    queryFn: () => api.get<ComplianceProfileDto>("/supplier-portal/compliance", NO_BRANCH),
  });
  const requests = usePortalList<ComplianceRequestDto>("compliance/requests", { page });
  const withdraw = useMutation({
    mutationFn: (request: ComplianceRequestDto) =>
      api.post(`/supplier-portal/compliance/requests/${request.id}/withdraw`, {}, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  const pending = Boolean(profile.data?.pendingRequestId);
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Title
          title="Compliance"
          description="Your VAT and tax registrations, trade licence, BFSA and BSTI licences and PSR as the shop has them. Ask for an update when one is renewed; the shop checks it against the certificate."
        />
        {profile.isSuccess && !editing ? (
          <Button onClick={() => setEditing(true)} disabled={pending}>
            <Pencil aria-hidden />
            Update your details
          </Button>
        ) : null}
      </div>
      {profile.isPending ? (
        <PageSkeleton rows={2} />
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => void profile.refetch()} />
      ) : (
        <>
          {pending ? (
            <Alert tone="info" title="Your update is waiting for the shop">
              You can send another once the shop has decided, or withdraw this one below.
            </Alert>
          ) : null}
          {editing ? (
            <ComplianceUpdateForm profile={profile.data} onDone={() => setEditing(false)} />
          ) : (
            <ComplianceItems items={profile.data.items} />
          )}
        </>
      )}
      <Section id="compliance-requests-title" title="Your updates">
        <PortalList
          caption="Your updates"
          query={requests}
          page={page}
          onPage={setPage}
          href={() => null}
          columns={[
            { header: "Sent", cell: (row) => formatDate(row.createdAt.slice(0, 10)) },
            {
              header: "Changes",
              cell: (row) =>
                Object.keys(row.changes)
                  .map((key) => CHANGE_LABELS[key as ChangeKey])
                  .join(", "),
            },
            {
              header: "Status",
              cell: (row) => (
                <span className="flex flex-col items-start gap-1">
                  <RequestStatusBadge status={row.status} />
                  {row.decisionNote ? (
                    <span className="text-xs text-muted-foreground">
                      The shop says: {row.decisionNote}
                    </span>
                  ) : null}
                </span>
              ),
            },
            {
              header: "Action",
              cell: (row) =>
                row.status === "submitted" ? (
                  <Button variant="outline" size="sm" onClick={() => setWithdrawing(row)}>
                    <Undo2 aria-hidden />
                    Withdraw
                  </Button>
                ) : null,
            },
          ]}
          card={(row) => (
            <>
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm">Sent {formatDate(row.createdAt.slice(0, 10))}</span>
                <RequestStatusBadge status={row.status} />
              </div>
              <ChangesTable request={row} compact />
              {row.decisionNote ? (
                <p className="text-sm">
                  <span className="text-muted-foreground">The shop says:</span> {row.decisionNote}
                </p>
              ) : null}
              {row.status === "submitted" ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onClick={() => setWithdrawing(row)}
                >
                  <Undo2 aria-hidden />
                  Withdraw
                </Button>
              ) : null}
            </>
          )}
          empty={{
            icon: Scale,
            title: "No updates sent",
            description: "Updates you ask for, and what the shop decided, appear here.",
          }}
        />
      </Section>
      <ConfirmDialog
        open={withdrawing !== null}
        onOpenChange={(open) => (open ? undefined : setWithdrawing(null))}
        title="Withdraw this update?"
        description="The shop no longer considers it; your details stay as they are on record."
        confirmLabel="Withdraw"
        destructive
        pending={withdraw.isPending}
        onConfirm={() => {
          if (!withdrawing) return;
          withdraw.mutate(withdrawing, {
            onSuccess: () => {
              toast.success("Update withdrawn");
              setWithdrawing(null);
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          });
        }}
      />
    </>
  );
}

function ComplianceUpdateForm({
  profile,
  onDone,
}: {
  profile: ComplianceProfileDto;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [id] = useState(uuidv7);
  const [before] = useState(() => valuesOf(profile.items));
  const [values, setValues] = useState<ComplianceValues>(before);
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Partial<Record<ChangeKey | "form", string>>>({});
  const [adding, setAdding] = useState(false);
  const documents = useQuery({
    queryKey: [...portalKeys.all, "documents"],
    queryFn: () =>
      api.get<SupplierDocumentDto[]>("/supplier-portal/documents", {
        ...NO_BRANCH,
        query: { status: "active" },
      }),
  });
  const send = useMutation({
    mutationFn: (body: unknown) =>
      api.post("/supplier-portal/compliance/requests", body, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: portalKeys.all }),
  });
  const set = (key: ChangeKey, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }));
  };
  const input = (key: ChangeKey, kind: "number" | "date") => (
    <Field
      key={key}
      id={`compliance-${key}`}
      label={CHANGE_LABELS[key]}
      error={errors[key]}
      hint={values[key] !== before[key] ? "Changed" : undefined}
    >
      <Input
        {...describedBy(`compliance-${key}`, errors[key])}
        type={kind === "date" ? "date" : "text"}
        value={values[key]}
        maxLength={kind === "date" ? undefined : 60}
        autoComplete="off"
        className={kind === "number" ? "font-mono" : undefined}
        inputMode={key === "bin" || key === "tin" ? "numeric" : undefined}
        onChange={(event) => set(key, event.target.value)}
      />
    </Field>
  );
  return (
    <>
      <form
        noValidate
        aria-labelledby="compliance-form-title"
        className="flex flex-col gap-5 rounded-lg border bg-card p-4 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          const checked = checkChanges(changesBetween(before, values));
          if (!checked.ok) return setErrors(checked.errors);
          send.mutate(
            { id, changes: checked.changes, documentIds, note: note.trim() || null },
            {
              onSuccess: () => {
                toast.success("Update sent to the shop");
                onDone();
              },
              onError: (failure) => {
                if (failure instanceof ApiError && failure.rule === "COMPLIANCE_REQUEST_STATE")
                  return setErrors({ form: "An update is already waiting for the shop" });
                const fields: Partial<Record<ChangeKey | "form", string>> = {};
                if (failure instanceof ApiError)
                  for (const issue of failure.fieldErrors) {
                    const key = issue.path.replace(/^changes\./, "");
                    if (key in CHANGE_LABELS) fields[key as ChangeKey] ??= issue.message;
                  }
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <div className="flex flex-col gap-1">
          <h2 id="compliance-form-title" className="text-lg font-semibold">
            Update your details
          </h2>
          <p className="text-sm text-muted-foreground">
            Change what was renewed or is wrong; leave the rest. Clear a box to remove it. Attach
            the new certificate so the shop can check it.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {COMPLIANCE_ITEMS.map((item) => {
            const fields = COMPLIANCE_FIELDS[item];
            return (
              <fieldset key={item} className="flex flex-col gap-3 rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">{COMPLIANCE_ITEM_LABELS[item]}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {fields.number ? input(fields.number, "number") : null}
                  {fields.expiry ? input(fields.expiry, "date") : null}
                </div>
              </fieldset>
            );
          })}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Supporting documents</legend>
          {documents.isPending ? (
            <PageSkeleton rows={1} />
          ) : documents.isError ? (
            <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />
          ) : documents.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No documents yet. Add the certificate first.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {documents.data.map((document) => (
                <li key={document.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    id={`compliance-doc-${document.id}`}
                    checked={documentIds.includes(document.id)}
                    onCheckedChange={(checked) =>
                      setDocumentIds((current) =>
                        checked === true
                          ? [...current, document.id]
                          : current.filter((value) => value !== document.id),
                      )
                    }
                  />
                  <Label htmlFor={`compliance-doc-${document.id}`} className="font-normal">
                    {document.title}{" "}
                    <span className="text-muted-foreground">
                      ({DOCUMENT_TYPE_LABELS[document.type]})
                    </span>
                  </Label>
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => setAdding(true)}
          >
            <FileUp aria-hidden />
            Add document
          </Button>
          <p className="text-xs text-muted-foreground">
            Documents you add are also kept under{" "}
            <Link href="/supplier/documents" className="underline">
              Documents
            </Link>
            .
          </p>
        </fieldset>
        <Field id="compliance-note" label="Note for the shop" hint="Optional">
          <Textarea
            id="compliance-note"
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {errors.form ? <FormError message={errors.form} /> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={send.isPending}>
            <FileBadge2 aria-hidden />
            Send for checking
          </Button>
        </div>
      </form>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          {adding ? (
            <DocumentForm
              path="/supplier-portal/documents"
              upload={async (body) => {
                const created = await api.post<SupplierDocumentDto>(
                  body.path,
                  body.body,
                  NO_BRANCH,
                );
                setDocumentIds((current) => [...current, created.id]);
                return created;
              }}
              onDone={() => {
                setAdding(false);
                void documents.refetch();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
