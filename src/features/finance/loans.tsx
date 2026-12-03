"use client";

import {
  addPaisa,
  businessDateOf,
  LOAN_TYPES,
  LOAN_REPAYMENT_METHODS,
  loanSchedule,
  type LoanRepaymentMethod,
  paisa,
  uuidv7,
  type LoanDto,
  type LoanInstalmentDto,
  type LoanType,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { HandCoins, Landmark, Plus } from "lucide-react";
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
import { StatusBadge } from "@/components/status-badge";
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
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { loanBody, LOAN_TYPE_LABELS, type LoanDraft } from "./assets-model";
import {
  detailedError,
  financeKeys,
  LedgerAccountSelect,
  MoneyAccountSelect,
  useFinanceMutation,
} from "./common";

const route = (id: string) => `/accounting/loans/${id}`;

/** The schedule as a list: each instalment's date, principal, interest and whether it is paid. */
/** One instalment; `paidAt` is undefined in a preview, null while due. */
type ScheduleRow = Pick<
  LoanInstalmentDto,
  "installmentNo" | "dueOn" | "principalPaisa" | "interestPaisa"
> & { readonly paidAt?: string | null };

function ScheduleList({ rows, caption }: { rows: readonly ScheduleRow[]; caption: string }) {
  const totals = rows.reduce(
    (sum, row) => ({
      principal: addPaisa(sum.principal, paisa(row.principalPaisa)),
      interest: addPaisa(sum.interest, paisa(row.interestPaisa)),
    }),
    { principal: paisa(0), interest: paisa(0) },
  );
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col divide-y rounded-md border text-sm" aria-label={caption}>
        {rows.map((row) => (
          <li key={row.installmentNo} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
            <span className="w-8 tabular-nums text-muted-foreground">{row.installmentNo}</span>
            <span className="min-w-0 flex-1 basis-28">{formatDate(row.dueOn)}</span>
            <span className="text-muted-foreground">
              <Money value={paisa(row.principalPaisa)} /> +{" "}
              <Money value={paisa(row.interestPaisa)} /> interest
            </span>
            <Money
              value={addPaisa(paisa(row.principalPaisa), paisa(row.interestPaisa))}
              className="w-28 text-right font-medium"
            />
            {row.paidAt ? (
              <Badge tone="success">Paid {formatDate(row.paidAt)}</Badge>
            ) : row.paidAt === null ? (
              <Badge tone="neutral">Due</Badge>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="flex flex-wrap items-baseline justify-end gap-x-3 text-sm">
        <span className="text-muted-foreground">
          Principal <Money value={totals.principal} /> · interest <Money value={totals.interest} />{" "}
          · total
        </span>
        <Money value={addPaisa(totals.principal, totals.interest)} className="font-semibold" />
      </p>
    </div>
  );
}

/** FIN-09: bank loans, owner's loans and leases with what is still owed. */
export function LoansList() {
  const { can } = useSession();
  const router = useRouter();
  const screen = useListScreen<LoanDto>({
    screen: "accounting.loans",
    path: "/loans",
    queryKey: (query) => financeKeys.list("loans", query),
    sort: "code",
    filters: { status: "active", type: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<LoanDto>[] = [
    {
      id: "code",
      header: "Code",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.code}
        </Link>
      ),
      meta: { label: "Code", sortField: "code", csv: (entry) => entry.code },
    },
    {
      id: "lender",
      header: "Lender",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.lender}</span>
          <span className="text-xs text-muted-foreground">
            {LOAN_TYPE_LABELS[row.original.type]}
          </span>
        </span>
      ),
      meta: { label: "Lender", csv: (entry) => entry.lender },
    },
    {
      id: "start",
      header: "Started",
      cell: ({ row }) => formatDate(row.original.startOn),
      meta: { label: "Started", sortField: "startOn", csv: (entry) => entry.startOn },
    },
    {
      id: "next",
      header: "Next due",
      cell: ({ row }) =>
        row.original.nextDue ? (
          <span className="flex flex-col">
            <span>{formatDate(row.original.nextDue.dueOn)}</span>
            <Money
              value={addPaisa(
                paisa(row.original.nextDue.principalPaisa),
                paisa(row.original.nextDue.interestPaisa),
              )}
              className="text-xs text-muted-foreground"
            />
          </span>
        ) : (
          "—"
        ),
      meta: { label: "Next due", csv: (entry) => entry.nextDue?.dueOn ?? "" },
    },
    {
      id: "outstanding",
      header: "Still owed",
      cell: ({ row }) => (
        <Money value={paisa(row.original.outstandingPaisa)} className="font-medium" />
      ),
      meta: { label: "Still owed", align: "right", csv: (entry) => entry.outstandingPaisa / 100 },
    },
  ];
  return (
    <>
      <PageHeader
        title="Loans"
        description="Money borrowed — bank loans, the owner's loans, leases — with each month's instalment of principal and interest."
        primaryAction={
          can("loan.manage") ? (
            <Button asChild>
              <Link href="/accounting/loans/new">
                <Plus aria-hidden />
                New loan
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Loans"
        exportName="loans"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code or lender",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "active",
                options: [
                  { value: "active", label: "Being repaid" },
                  { value: "closed", label: "Repaid" },
                  { value: "all", label: "All loans" },
                ],
                onChange: (value) => update({ status: value }),
              },
              {
                key: "type",
                label: "Kind",
                value: state.filters.type || "any",
                options: [
                  { value: "any", label: "Any kind" },
                  ...LOAN_TYPES.map((value) => ({ value, label: LOAN_TYPE_LABELS[value] })),
                ],
                onChange: (value) => update({ type: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{entry.lender}</span>
              <Money value={paisa(entry.outstandingPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">
              <span className="font-mono">{entry.code}</span> · {LOAN_TYPE_LABELS[entry.type]}
            </span>
            <span className="text-sm text-muted-foreground">
              {entry.nextDue ? `Next due ${formatDate(entry.nextDue.dueOn)}` : "Repaid"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Landmark}
            title={screen.filtered ? "No loans match" : "No loans"}
            description="Record a loan when money is borrowed; its instalments are then paid from here."
          />
        }
      />
    </>
  );
}

/** FIN-09: money borrowed, with the repayment schedule shown before it is recorded. */
/** D-159 (Q-FIN1): how a loan is repaid. */
const REPAYMENT_LABELS: Readonly<Record<LoanRepaymentMethod, string>> = {
  emi: "Equal monthly instalments (EMI)",
  equal_principal: "Equal principal plus the month's interest",
};

export function LoanForm() {
  const router = useRouter();
  const { me } = useSession();
  const mutation = useFinanceMutation<LoanDto>();
  const [id] = useState(uuidv7);
  const [draft, setDraft] = useState<LoanDraft>({
    code: "",
    type: "bank_loan",
    lender: "",
    branchId: "",
    principal: null,
    rate: "",
    startOn: businessDateOf(new Date()),
    termMonths: "12",
    repaymentMethod: "emi",
    cashAccountId: "",
    liabilityAccountId: "",
    note: "",
  });
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const change = (patch: Partial<LoanDraft>) => {
    setTouched(true);
    setProblem(null);
    setDraft((current) => ({ ...current, ...patch }));
  };
  const errorFor = (field: string) => (problem?.field === field ? problem.message : undefined);
  const result = loanBody(draft);
  const schedule =
    "body" in result ? loanSchedule({ ...result.body, method: result.body.repaymentMethod }) : null;
  return (
    <>
      <PageHeader
        title="New loan"
        breadcrumbs={[{ label: "Loans", href: "/accounting/loans" }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          if ("problem" in result) return setProblem(result.problem);
          mutation.mutate(
            { method: "post", path: "/loans", body: { id, ...result.body } },
            {
              onSuccess: (loan) => {
                setSaved(true);
                toast.success(`Loan ${loan.code} recorded`);
                router.push(route(loan.id));
              },
              onError: (failure) => {
                const issue = failure instanceof ApiError ? failure.fieldErrors[0] : undefined;
                setProblem(
                  issue
                    ? { field: issue.path, message: issue.message }
                    : { field: "", message: errorMessage(failure) },
                );
              },
            },
          );
        }}
        dirty={touched && !saved}
        pending={mutation.isPending}
        submitLabel="Record loan"
        onCancel={() => router.back()}
        error={<FormError message={problem && problem.field === "" ? problem.message : null} />}
      >
        <FormSection title="The loan">
          <Field id="loan-code" label="Code" required error={errorFor("code")}>
            <Input
              id="loan-code"
              value={draft.code}
              maxLength={30}
              placeholder="e.g. LN-2026-01"
              onChange={(event) => change({ code: event.target.value })}
            />
          </Field>
          <Field id="loan-type" label="Kind" required>
            <SelectControl
              id="loan-type"
              value={draft.type}
              onChange={(type) => change({ type: type as LoanType })}
              placeholder="Choose"
              options={LOAN_TYPES.map((value) => ({ value, label: LOAN_TYPE_LABELS[value] }))}
            />
          </Field>
          <Field id="loan-lender" label="Lender" required error={errorFor("lender")}>
            <Input
              id="loan-lender"
              value={draft.lender}
              maxLength={160}
              placeholder="e.g. Sonali Bank, Rajshahi branch"
              onChange={(event) => change({ lender: event.target.value })}
            />
          </Field>
          <Field id="loan-branch" label="Books of" hint="A branch, or the business as a whole">
            <SelectControl
              id="loan-branch"
              value={draft.branchId}
              onChange={(branchId) => change({ branchId, cashAccountId: "" })}
              placeholder="The whole business"
              noneLabel="The whole business"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          <Field id="loan-liability" label="Liability account">
            <LedgerAccountSelect
              id="loan-liability"
              type="liability"
              value={draft.liabilityAccountId}
              onChange={(liabilityAccountId) => change({ liabilityAccountId })}
              defaultLabel="2400 · Loans payable (usual)"
            />
          </Field>
        </FormSection>
        <FormSection
          title="Terms"
          description="Equal principal every month with a month's interest on what is still owed; the first instalment falls a month after the money came in."
        >
          <Field id="loan-principal" label="Amount borrowed" required error={errorFor("principal")}>
            <MoneyInput
              id="loan-principal"
              value={draft.principal}
              onChange={(principal) => change({ principal })}
            />
          </Field>
          <Field
            id="loan-rate"
            label="Yearly interest (%)"
            hint="Leave empty for an interest-free loan"
            error={errorFor("rate")}
          >
            <Input
              id="loan-rate"
              inputMode="decimal"
              value={draft.rate}
              onChange={(event) => change({ rate: event.target.value })}
            />
          </Field>
          <Field id="loan-start" label="Received on" required error={errorFor("startOn")}>
            <Input
              id="loan-start"
              type="date"
              value={draft.startOn}
              max={businessDateOf(new Date())}
              onChange={(event) => change({ startOn: event.target.value })}
            />
          </Field>
          <Field id="loan-term" label="Months to repay" required error={errorFor("termMonths")}>
            <Input
              id="loan-term"
              inputMode="numeric"
              value={draft.termMonths}
              onChange={(event) => change({ termMonths: event.target.value })}
            />
          </Field>
          <Field
            id="loan-method"
            label="Repaid as"
            hint="As agreed with the lender; the schedule below shows each instalment."
          >
            <SelectControl
              id="loan-method"
              value={draft.repaymentMethod}
              onChange={(value) => change({ repaymentMethod: value as LoanRepaymentMethod })}
              placeholder="Choose"
              options={LOAN_REPAYMENT_METHODS.map((value) => ({
                value,
                label: REPAYMENT_LABELS[value],
              }))}
            />
          </Field>
          <Field id="loan-cash" label="Received into" required error={errorFor("cashAccountId")}>
            <MoneyAccountSelect
              id="loan-cash"
              branchId={draft.branchId || undefined}
              value={draft.cashAccountId}
              onChange={(cashAccountId) => change({ cashAccountId })}
              invalid={Boolean(errorFor("cashAccountId"))}
            />
          </Field>
          <Field id="loan-note" label="Note" hint="Optional" className="md:col-span-2">
            <Textarea
              id="loan-note"
              value={draft.note}
              maxLength={500}
              onChange={(event) => change({ note: event.target.value })}
            />
          </Field>
        </FormSection>
        <FormSection title="Repayment schedule">
          <div className="md:col-span-2">
            {schedule ? (
              <ScheduleList rows={schedule} caption="Repayment schedule" />
            ) : (
              <p className="text-sm text-muted-foreground">
                Fill in the loan to see each month&apos;s instalment.
              </p>
            )}
          </div>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** FIN-09: one loan — its schedule, and paying the next instalment. */
export function LoanPage({ id }: { id: string }) {
  const { can } = useSession();
  const loan = useQuery({
    queryKey: financeKeys.one("loans", id),
    queryFn: () => api.get<LoanDto>(`/loans/${encodeURIComponent(id)}`),
  });
  const [paying, setPaying] = useState(false);
  const crumbs = [{ label: "Loans", href: "/accounting/loans" }];
  if (loan.isPending || loan.isError)
    return (
      <>
        <PageHeader title="Loan" breadcrumbs={crumbs} />
        {loan.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={loan.error} onRetry={() => void loan.refetch()} />
        )}
      </>
    );
  const data = loan.data;
  const paid = data.schedule.filter((row) => row.paidAt !== null).length;
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Lender", value: data.lender },
    { label: "Borrowed", value: <Money value={paisa(data.principalPaisa)} /> },
    { label: "Interest", value: `${formatPercent(data.rateBp)} a year` },
    {
      label: "Repaid as",
      value:
        data.repaymentMethod === "equal_principal" ? (
          REPAYMENT_LABELS.equal_principal
        ) : (
          <span>
            {REPAYMENT_LABELS.emi}
            {data.emiPaisa ? (
              <>
                {" "}
                of <Money value={paisa(data.emiPaisa)} />
              </>
            ) : null}
          </span>
        ),
    },
    {
      label: "Still owed",
      value: <Money value={paisa(data.outstandingPaisa)} className="font-medium" />,
    },
  ];
  return (
    <>
      <DocumentPage
        title={`${data.code} · ${LOAN_TYPE_LABELS[data.type]}`}
        breadcrumbs={[...crumbs, { label: data.code }]}
        status={
          <StatusBadge
            status={data.isActive ? "active" : "completed"}
            label={data.isActive ? "Being repaid" : "Repaid"}
          />
        }
        facts={facts}
        primaryAction={
          data.nextDue && can("loan.manage") ? (
            <Button onClick={() => setPaying(true)}>
              <HandCoins aria-hidden />
              Pay instalment {data.nextDue.installmentNo}
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "schedule",
            label: `Schedule (${paid}/${data.schedule.length} paid)`,
            content: (
              <div className="flex flex-col gap-3 text-sm">
                <p className="text-muted-foreground">
                  Received {formatDate(data.startOn)} · {data.termMonths} months ·{" "}
                  {data.branch ? data.branch.name : "the whole business"} · account{" "}
                  {data.liabilityAccount.code} {data.liabilityAccount.name} · recorded{" "}
                  {formatDateTime(data.createdAt)}
                </p>
                {data.note ? <p>Note: {data.note}</p> : null}
                <ScheduleList rows={data.schedule} caption="Instalments" />
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "loan", entityId: data.id }}
      />
      <Dialog open={paying} onOpenChange={setPaying}>
        <DialogContent>
          {paying && data.nextDue ? (
            <RepayForm loan={data} instalment={data.nextDue} onDone={() => setPaying(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RepayForm({
  loan,
  instalment,
  onDone,
}: {
  loan: LoanDto;
  instalment: LoanInstalmentDto;
  onDone: () => void;
}) {
  const mutation = useFinanceMutation<LoanDto>();
  const [paidOn, setPaidOn] = useState(businessDateOf(new Date()));
  const [cashAccountId, setCashAccountId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const total = addPaisa(paisa(instalment.principalPaisa), paisa(instalment.interestPaisa));
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!cashAccountId) return setProblem("Choose where it is paid from");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/loans/${loan.id}/repayments`,
            body: { installmentNo: instalment.installmentNo, paidOn, cashAccountId },
          },
          {
            onSuccess: () => {
              toast.success(`Instalment ${instalment.installmentNo} paid`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Pay instalment {instalment.installmentNo}</DialogTitle>
        <DialogDescription>
          Due {formatDate(instalment.dueOn)}: <Money value={paisa(instalment.principalPaisa)} />{" "}
          principal and <Money value={paisa(instalment.interestPaisa)} /> interest, together{" "}
          <Money value={total} />.
        </DialogDescription>
      </DialogHeader>
      <Field id="repay-date" label="Paid on" required>
        <Input
          id="repay-date"
          type="date"
          value={paidOn}
          max={businessDateOf(new Date())}
          onChange={(event) => setPaidOn(event.target.value)}
        />
      </Field>
      <Field id="repay-cash" label="Paid from" required>
        <MoneyAccountSelect
          id="repay-cash"
          branchId={loan.branch?.id}
          value={cashAccountId}
          onChange={setCashAccountId}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Pay <Money value={total} className="text-inherit" />
        </Button>
      </DialogFooter>
    </form>
  );
}
