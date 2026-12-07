"use client";

import {
  businessDateOf,
  paisa,
  PAYROLL_RUN_STATUSES,
  SALARY_PAYMENT_METHODS,
  uuidv7,
  type CashAccountType,
  type Paisa,
  type PayrollRunDto,
  type PayrollRunStatus,
  type PayslipDto,
  type SalaryPaymentMethod,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Ban,
  Banknote,
  CheckCheck,
  FileDown,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  WalletCards,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import { detailedError } from "@/features/finance/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { hrKeys, useHrMutation } from "./api";
import {
  isAdjustment,
  lastMonth,
  PAY_METHOD_LABELS,
  periodLabel,
  RUN_STATUS_LABELS,
} from "./payroll-model";
import { PayslipView } from "./payslip";
import { hoursText } from "./roster-model";

const route = (id: string) => `/hr/payroll/${id}`;

const RUN_TONE: Readonly<Record<PayrollRunStatus, Status>> = {
  draft: "draft",
  approved: "approved",
  paid: "completed",
  cancelled: "cancelled",
};

export function RunStatusBadge({ status }: { status: PayrollRunStatus }) {
  return <StatusBadge status={RUN_TONE[status]} label={RUN_STATUS_LABELS[status]} />;
}

/** HRM-08: the account each way of paying salaries leaves from. */
const METHOD_ACCOUNT: Readonly<Record<SalaryPaymentMethod, CashAccountType>> = {
  cash: "safe",
  bank: "bank",
  mfs: "mfs",
};

function PayBy({ run }: { run: Pick<PayrollRunDto, "payByOn" | "overdue" | "status"> }) {
  if (run.status === "paid" || run.status === "cancelled") return <>{formatDate(run.payByOn)}</>;
  return run.overdue ? (
    <Badge tone="destructive">Late: due {formatDate(run.payByOn)}</Badge>
  ) : (
    <>{formatDate(run.payByOn)}</>
  );
}

const columns: ColumnDef<PayrollRunDto>[] = [
  {
    id: "period",
    header: "Month",
    cell: ({ row }) => <span className="font-medium">{periodLabel(row.original.period)}</span>,
    meta: { label: "Month", sortField: "period", csv: (run) => run.period },
  },
  {
    id: "branch",
    header: "Staff of",
    cell: ({ row }) => row.original.branch?.code ?? "Every branch",
    meta: { label: "Staff of", csv: (run) => run.branch?.code ?? "all" },
  },
  {
    id: "staff",
    header: "Paid",
    cell: ({ row }) => `${row.original.paidCount} of ${row.original.employeeCount}`,
    meta: { label: "Paid", lowPriority: true, csv: (run) => run.paidCount },
  },
  {
    id: "net",
    header: "Net pay",
    cell: ({ row }) => <Money value={paisa(row.original.netPaisa)} />,
    meta: { label: "Net pay", align: "right", csv: (run) => run.netPaisa / 100 },
  },
  {
    id: "payBy",
    header: "Pay by",
    cell: ({ row }) => <PayBy run={row.original} />,
    meta: { label: "Pay by", csv: (run) => run.payByOn },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <RunStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (run) => RUN_STATUS_LABELS[run.status] },
  },
];

/** HRM-07: a month's salaries for the business or a branch, from draft to paid. */
export function PayrollRunsList() {
  const router = useRouter();
  const { me, can } = useSession();
  const [creating, setCreating] = useState(false);
  const screen = useListScreen<PayrollRunDto>({
    screen: "hr.payroll",
    path: "/payroll-runs",
    queryKey: (query) => hrKeys.list("payroll-runs", query),
    sort: "-period",
    filters: { status: "", branchId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Payroll"
        description="Each month's salaries from attendance, leave, overtime and advances: checked as a draft, approved by someone else, then paid in cash, by bank file or to wallets."
        primaryAction={
          can("payroll.run") ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              New payroll run
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(run) => run.id}
        onOpen={(run) => router.push(route(run.id))}
        caption="Payroll runs"
        exportName="payroll-runs"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...PAYROLL_RUN_STATUSES.map((value) => ({
                    value,
                    label: RUN_STATUS_LABELS[value],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId || "any",
                options: [
                  { value: "any", label: "Every branch" },
                  ...me.branches.map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (value) => update({ branchId: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(run) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{periodLabel(run.period)}</span>
              <RunStatusBadge status={run.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {run.branch?.code ?? "Every branch"} · {run.employeeCount} staff · net{" "}
              <Money value={paisa(run.netPaisa)} className="text-inherit" />
            </span>
            <span className="text-sm">
              Pay by <PayBy run={run} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Banknote}
            title="No payroll runs"
            description="Run last month's payroll once attendance and leave are in."
          />
        }
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          {creating ? <RunForm onDone={() => setCreating(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RunForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const { me } = useSession();
  const mutation = useHrMutation<PayrollRunDto>();
  const [id] = useState(uuidv7);
  const today = businessDateOf(new Date());
  const [period, setPeriod] = useState(lastMonth(today));
  const [branchId, setBranchId] = useState("");
  const [festivalBonus, setFestivalBonus] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!/^\d{4}-\d{2}$/.test(period)) return setProblem("Choose the month");
        if (period >= today.slice(0, 7)) return setProblem("Run a month once it has ended");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/payroll-runs",
            body: { id, period, branchId: branchId || null, festivalBonus },
          },
          {
            onSuccess: (run) => {
              toast.success(`${periodLabel(run.period)} payroll worked out`);
              onDone();
              router.push(route(run.id));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>New payroll run</DialogTitle>
        <DialogDescription>
          Works out every payslip from salary, attendance, leave, overtime and advances. It stays a
          draft until approved.
        </DialogDescription>
      </DialogHeader>
      <Field id="run-period" label="Month" required>
        <Input
          id="run-period"
          type="month"
          value={period}
          max={lastMonth(today)}
          onChange={(event) => setPeriod(event.target.value)}
        />
      </Field>
      <Field id="run-branch" label="Staff of">
        <SelectControl
          id="run-branch"
          value={branchId}
          onChange={setBranchId}
          placeholder="Every branch"
          noneLabel="Every branch"
          options={me.branches.map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </Field>
      <SwitchRow
        id="run-bonus"
        label="Festival bonus"
        description="One month's basic to everyone with the service for it (Eid, Puja)."
        checked={festivalBonus}
        onCheckedChange={setFestivalBonus}
      />
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Work it out
        </Button>
      </DialogFooter>
    </form>
  );
}

function useRun(id: string) {
  return useQuery({
    queryKey: hrKeys.one("payroll-runs", id),
    queryFn: () => api.get<PayrollRunDto>(`/payroll-runs/${encodeURIComponent(id)}`),
  });
}

type RunDialog = "approve" | "cancel" | "recalculate" | "pay" | null;

/** HRM-07/08/16: one payroll run — its payslips, approval and payment. */
export function PayrollRunPage({ id }: { id: string }) {
  const { me, can } = useSession();
  const run = useRun(id);
  const mutation = useHrMutation<PayrollRunDto>();
  const [dialog, setDialog] = useState<RunDialog>(null);
  const [slipId, setSlipId] = useState<string | null>(null);
  const download = useMutation({
    mutationFn: async (method: "bank" | "mfs") => {
      const { blob, fileName } = await api.download(
        `/payroll-runs/${id}/payment-file`,
        `salaries-${method}.csv`,
        { query: { method } },
      );
      saveBlob(fileName, blob);
    },
    onError: (error) => toast.error(detailedError(error)),
  });
  const crumbs = [{ label: "Payroll", href: "/hr/payroll" }];
  if (run.isPending || run.isError)
    return (
      <>
        <PageHeader title="Payroll run" breadcrumbs={crumbs} />
        {run.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={run.error} onRetry={() => void run.refetch()} />
        )}
      </>
    );
  const data = run.data;
  const payslips = data.payslips ?? [];
  const slip = payslips.find((entry) => entry.id === slipId) ?? null;
  const title = `${periodLabel(data.period)} payroll`;
  const step = (path: "approve" | "cancel" | "recalculate", done: string) =>
    mutation.mutate(
      { method: "post", path: `/payroll-runs/${data.id}/${path}` },
      {
        onSuccess: () => {
          toast.success(done);
          setDialog(null);
        },
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  const unpaid = SALARY_PAYMENT_METHODS.filter((method) => (data.unpaidByMethod[method] ?? 0) > 0);
  const actions = [
    ...(data.status === "draft" && can("payroll.run")
      ? [{ label: "Work it out again", icon: RefreshCw, onSelect: () => setDialog("recalculate") }]
      : []),
    ...(data.status === "approved" && can("payroll.approve") && (data.unpaidByMethod.bank ?? 0) > 0
      ? [{ label: "Bank file", icon: FileDown, onSelect: () => download.mutate("bank") }]
      : []),
    ...(data.status === "approved" && can("payroll.approve") && (data.unpaidByMethod.mfs ?? 0) > 0
      ? [{ label: "Wallet list", icon: FileDown, onSelect: () => download.mutate("mfs") }]
      : []),
    ...(data.status === "draft" && can("payroll.run")
      ? [
          {
            label: "Cancel run",
            icon: Ban,
            destructive: true,
            onSelect: () => setDialog("cancel"),
          },
        ]
      : []),
  ];
  return (
    <>
      <DocumentPage
        title={title}
        breadcrumbs={[...crumbs, { label: periodLabel(data.period) }]}
        status={<RunStatusBadge status={data.status} />}
        facts={[
          { label: "Staff of", value: data.branch?.code ?? "Every branch" },
          { label: "Staff", value: `${data.paidCount} of ${data.employeeCount} paid` },
          { label: "Net pay", value: <Money value={paisa(data.netPaisa)} /> },
          { label: "Pay by", value: <PayBy run={data} /> },
        ]}
        primaryAction={
          data.status === "draft" && can("payroll.approve") ? (
            <Button onClick={() => setDialog("approve")}>
              <CheckCheck aria-hidden />
              Approve
            </Button>
          ) : data.status === "approved" && can("payroll.approve") && unpaid.length > 0 ? (
            <Button onClick={() => setDialog("pay")}>
              <WalletCards aria-hidden />
              Record payment
            </Button>
          ) : undefined
        }
        actions={actions}
        tabs={[
          {
            value: "payslips",
            label: "Payslips",
            content: (
              <div className="flex flex-col gap-3">
                {data.status === "draft" && (data.pendingAttendance ?? 0) > 0 ? (
                  <Alert tone="warning" title="Attendance waiting for approval">
                    {data.pendingAttendance} day{data.pendingAttendance === 1 ? "" : "s"} in{" "}
                    {periodLabel(data.period)} still wait for approval and count as worked. Approve
                    or correct them, then work the payroll out again.
                  </Alert>
                ) : null}
                {data.status === "draft" && (data.skipped?.length ?? 0) > 0 ? (
                  <Alert tone="info" title="Left out of this run">
                    {(data.skipped ?? [])
                      .map(
                        (entry) =>
                          `${entry.employee.name} (${entry.reason === "no_salary_structure" ? "no salary set" : "in another run"})`,
                      )
                      .join(", ")}
                    .
                  </Alert>
                ) : null}
                {data.overdue && data.status !== "paid" && data.status !== "cancelled" ? (
                  <Alert tone="destructive" title="Wages are late">
                    The law wants them paid by {formatDate(data.payByOn)}.
                  </Alert>
                ) : null}
                <dl className="grid grid-cols-3 gap-3 text-sm">
                  <div className="rounded-md border p-3">
                    <dt className="text-muted-foreground">Gross</dt>
                    <dd className="font-medium">
                      <Money value={paisa(data.grossPaisa)} />
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-muted-foreground">Deductions</dt>
                    <dd className="font-medium">
                      <Money value={paisa(data.deductionsPaisa)} />
                    </dd>
                  </div>
                  <div className="rounded-md border p-3">
                    <dt className="text-muted-foreground">Net</dt>
                    <dd className="font-semibold">
                      <Money value={paisa(data.netPaisa)} />
                    </dd>
                  </div>
                </dl>
                {payslips.length === 0 ? (
                  <EmptyState
                    icon={Banknote}
                    title="No payslips"
                    description="Nobody in scope has a salary set for this month."
                  />
                ) : (
                  <div className="rounded-lg border">
                    <Table>
                      <caption className="sr-only">Payslips</caption>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Employee</TableHead>
                          <TableHead className="text-right">Days</TableHead>
                          <TableHead className="text-right">Overtime</TableHead>
                          <TableHead className="text-right">Gross</TableHead>
                          <TableHead className="text-right">Deductions</TableHead>
                          <TableHead className="text-right">Net</TableHead>
                          <TableHead>Paid</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {payslips.map((payslip) => (
                          <TableRow key={payslip.id}>
                            <TableCell>
                              <button
                                type="button"
                                className="flex flex-col text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                                onClick={() => setSlipId(payslip.id)}
                              >
                                <span className="font-medium">{payslip.employee.name}</span>
                                <span className="font-mono text-xs text-muted-foreground">
                                  {payslip.employee.code}
                                </span>
                              </button>
                            </TableCell>
                            <TableCell className="text-right">
                              {payslip.workedDays}
                              {payslip.absentDays > 0 ? (
                                <span className="block text-xs text-destructive-strong">
                                  {payslip.absentDays} absent
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right">
                              {payslip.overtimeMinutes > 0
                                ? hoursText(payslip.overtimeMinutes)
                                : "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={paisa(payslip.grossPaisa)} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={paisa(payslip.deductionsPaisa)} />
                            </TableCell>
                            <TableCell className="text-right font-medium">
                              <Money value={paisa(payslip.netPaisa)} />
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-sm">
                              {payslip.paidAt ? (
                                formatDate(payslip.paidAt)
                              ) : (
                                <span className="text-muted-foreground">
                                  {PAY_METHOD_LABELS[payslip.paymentMethod]}
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            ),
          },
          {
            value: "details",
            label: "Details",
            content: (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {(
                  [
                    ["Festival bonus", data.festivalBonus ? "Paid in this run" : "No"],
                    [
                      "Worked out",
                      `${formatDateTime(data.createdAt)}${data.createdBy ? ` by ${data.createdBy.name}` : ""}`,
                    ],
                    [
                      "Approved",
                      data.approvedAt
                        ? `${formatDateTime(data.approvedAt)}${data.approvedBy ? ` by ${data.approvedBy.name}` : ""}`
                        : "—",
                    ],
                    ["Paid", data.paidAt ? formatDateTime(data.paidAt) : "—"],
                    ...SALARY_PAYMENT_METHODS.map(
                      (method) =>
                        [
                          `Still to pay · ${PAY_METHOD_LABELS[method]}`,
                          <Money key={method} value={paisa(data.unpaidByMethod[method] ?? 0)} />,
                        ] as const,
                    ),
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="flex flex-col gap-0.5">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ),
          },
        ]}
        timeline={{ entityType: "payroll_run", entityId: data.id }}
      />
      <ConfirmDialog
        open={dialog === "approve"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title={`Approve ${title}?`}
        description={
          <>
            {data.employeeCount} payslips, net <Money value={paisa(data.netPaisa)} />. Salaries
            become payable in the accounts; payslips can no longer be adjusted. Someone other than
            the person who worked it out approves it.
          </>
        }
        confirmLabel="Approve"
        pending={mutation.isPending}
        onConfirm={() => step("approve", `${title} approved`)}
      />
      <ConfirmDialog
        open={dialog === "recalculate"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title="Work it out again?"
        description="Every payslip is worked out afresh from today's attendance, leave and salaries. Adjustments made by hand are dropped."
        confirmLabel="Work it out again"
        pending={mutation.isPending}
        onConfirm={() => {
          setSlipId(null);
          step("recalculate", "Payroll worked out again");
        }}
      />
      <ConfirmDialog
        open={dialog === "cancel"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title={`Cancel ${title}?`}
        description="The draft is dropped; the month can be run again."
        confirmLabel="Cancel run"
        destructive
        pending={mutation.isPending}
        onConfirm={() => step("cancel", `${title} cancelled`)}
      />
      <Dialog open={dialog === "pay"} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "pay" ? (
            <PaymentForm run={data} methods={unpaid} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={slip !== null} onOpenChange={(open) => (open ? null : setSlipId(null))}>
        <DialogContent className="md:max-w-3xl">
          {slip ? (
            <PayslipDialog
              run={data}
              payslip={slip}
              businessName={me.business.name}
              canAdjust={data.status === "draft" && can("payroll.run")}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PaymentForm({
  run,
  methods,
  onDone,
}: {
  run: PayrollRunDto;
  methods: readonly SalaryPaymentMethod[];
  onDone: () => void;
}) {
  const mutation = useHrMutation();
  const [id] = useState(uuidv7);
  const [method, setMethod] = useState<SalaryPaymentMethod>(methods[0] ?? "cash");
  const [accountId, setAccountId] = useState("");
  const [paidOn, setPaidOn] = useState(businessDateOf(new Date()));
  const [reference, setReference] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const accounts = useCashAccounts({ type: METHOD_ACCOUNT[method], status: "active" });
  const usable = (accounts.data ?? []).filter(
    (account) => !run.branch || !account.branch || account.branch.id === run.branch.id,
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!accountId) return setProblem("Choose where the money leaves from");
        if (method !== "cash" && reference.trim() === "")
          return setProblem("Enter the bank batch or wallet transaction reference");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/payroll-runs/${run.id}/payments`,
            body: {
              id,
              method,
              cashAccountId: accountId,
              paidOn,
              reference: reference.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success(`${PAY_METHOD_LABELS[method]} salaries recorded as paid`);
              onDone();
            },
            onError: (failure) => {
              if (failure instanceof ApiError && failure.rule === "DIGITAL_WAGE_CONSENT") {
                const ids = (failure.details as { employeeIds?: string[] }).employeeIds ?? [];
                const names = ids.map(
                  (employeeId) =>
                    run.payslips?.find((slip) => slip.employee.id === employeeId)?.employee
                      .name ?? "an employee",
                );
                return setProblem(
                  `Wages go to a bank account or wallet only with the worker's written consent. None is on record for ${names.join(", ")}. Record it on their Consents tab, or pay them in cash.`,
                );
              }
              setProblem(detailedError(failure));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record salary payment</DialogTitle>
        <DialogDescription>
          Marks every unpaid payslip paid this way as paid, and takes the money out of the account.
        </DialogDescription>
      </DialogHeader>
      <Field id="pay-method" label="Paid by">
        <SelectControl
          id="pay-method"
          value={method}
          onChange={(value) => {
            setMethod(value as SalaryPaymentMethod);
            setAccountId("");
          }}
          placeholder="Paid by"
          options={methods.map((value) => ({
            value,
            label: `${PAY_METHOD_LABELS[value]} · ${formatMoney(paisa(run.unpaidByMethod[value] ?? 0))}`,
          }))}
        />
      </Field>
      <p className="text-sm" aria-live="polite">
        To pay: <Money value={paisa(run.unpaidByMethod[method] ?? 0)} className="font-medium" />
      </p>
      <Field id="pay-account" label="From" required>
        <SelectControl
          id="pay-account"
          value={accountId}
          onChange={setAccountId}
          placeholder={accounts.isPending ? "Loading…" : "Choose the account"}
          options={usable.map((account) => ({
            value: account.id,
            label: cashAccountLabel(account),
          }))}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="pay-date" label="Paid on">
          <Input
            id="pay-date"
            type="date"
            value={paidOn}
            max={businessDateOf(new Date())}
            onChange={(event) => setPaidOn(event.target.value)}
          />
        </Field>
        <Field
          id="pay-reference"
          label="Reference"
          required={method !== "cash"}
          hint={method === "cash" ? "Optional" : undefined}
        >
          <Input
            id="pay-reference"
            value={reference}
            maxLength={80}
            className="font-mono"
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Record payment
        </Button>
      </DialogFooter>
    </form>
  );
}

async function downloadPayslip(payslip: PayslipDto) {
  try {
    const { blob, fileName } = await api.download(
      `/payslips/${payslip.id}/pdf`,
      `payslip-${payslip.period}-${payslip.employee.code}.pdf`,
    );
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(detailedError(error));
  }
}

/** A payslip, its PDF and print, and adjustments while the run is a draft. */
export function PayslipDialog({
  run,
  payslip,
  businessName,
  canAdjust,
}: {
  run?: PayrollRunDto;
  payslip: PayslipDto;
  businessName: string;
  canAdjust: boolean;
}) {
  const mutation = useHrMutation();
  const adjustments = payslip.lines.filter(isAdjustment);
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>
          {payslip.employee.name} · {periodLabel(payslip.period)}
        </DialogTitle>
        <DialogDescription>
          {run ? `${RUN_STATUS_LABELS[run.status]} payroll run.` : "Payslip."}
        </DialogDescription>
      </DialogHeader>
      <PayslipView payslip={payslip} businessName={businessName} />
      {canAdjust && run ? (
        <section aria-labelledby="adjust-title" className="flex flex-col gap-2">
          <h3 id="adjust-title" className="text-sm font-semibold">
            Adjustments
          </h3>
          {adjustments.length > 0 ? (
            <ul className="flex flex-col gap-1 text-sm" aria-label="Adjustments">
              {adjustments.map((line) => (
                <li key={line.id ?? line.label} className="flex items-center justify-between gap-2">
                  <span>
                    {line.label} ·{" "}
                    <Money value={paisa(Math.abs(line.amountPaisa))} className="text-inherit" />{" "}
                    {line.code === "adjustment_deduction" ? "deducted" : "added"}
                  </span>
                  {line.id ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={mutation.isPending}
                      aria-label={`Remove ${line.label}`}
                      onClick={() =>
                        mutation.mutate(
                          {
                            method: "delete",
                            path: `/payroll-runs/${run.id}/payslips/${payslip.id}/adjustments/${line.id}`,
                          },
                          {
                            onSuccess: () => toast.success(`${line.label} removed`),
                            onError: (failure) => toast.error(detailedError(failure)),
                          },
                        )
                      }
                    >
                      <Trash2 aria-hidden />
                      Remove
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <AdjustmentForm runId={run.id} payslipId={payslip.id} />
        </section>
      ) : null}
      <DialogFooter>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer aria-hidden />
          Print
        </Button>
        <Button variant="outline" onClick={() => void downloadPayslip(payslip)}>
          <FileDown aria-hidden />
          PDF
        </Button>
      </DialogFooter>
      <PrintRoot page="A5" margin="10mm">
        <PayslipView payslip={payslip} businessName={businessName} print />
      </PrintRoot>
    </div>
  );
}

function AdjustmentForm({ runId, payslipId }: { runId: string; payslipId: string }) {
  const mutation = useHrMutation();
  const [kind, setKind] = useState<"earning" | "deduction">("earning");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-[9rem_1fr_9rem_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        if (label.trim() === "") return setProblem("Say what it is for");
        if (amount === null || amount <= 0) return setProblem("Enter the amount");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/payroll-runs/${runId}/payslips/${payslipId}/adjustments`,
            body: { kind, label: label.trim(), amountPaisa: amount },
          },
          {
            onSuccess: () => {
              toast.success(`${label.trim()} ${kind === "earning" ? "added" : "deducted"}`);
              setLabel("");
              setAmount(null);
            },
            onError: (failure) => setProblem(detailedError(failure)),
          },
        );
      }}
    >
      <Field id="adjust-kind" label="Kind">
        <SelectControl
          id="adjust-kind"
          value={kind}
          onChange={(value) => setKind(value as "earning" | "deduction")}
          placeholder="Kind"
          options={[
            { value: "earning", label: "Add" },
            { value: "deduction", label: "Deduct" },
          ]}
        />
      </Field>
      <Field id="adjust-label" label="For">
        <Input
          id="adjust-label"
          value={label}
          maxLength={80}
          placeholder="e.g. Night allowance"
          onChange={(event) => setLabel(event.target.value)}
        />
      </Field>
      <Field id="adjust-amount" label="Amount">
        <MoneyInput id="adjust-amount" value={amount} onChange={setAmount} />
      </Field>
      <Button
        type="submit"
        variant="outline"
        disabled={mutation.isPending}
        aria-busy={mutation.isPending}
      >
        <Plus aria-hidden />
        Add
      </Button>
      {problem ? (
        <div className="sm:col-span-4">
          <FormError message={problem} />
        </div>
      ) : null}
    </form>
  );
}

/**
 * Payslips of one person: their own (`mine`, self-service, approved runs only) or an employee's
 * for those who see payroll.
 */
export function PayslipList({ employeeId, mine = false }: { employeeId?: string; mine?: boolean }) {
  const { me } = useSession();
  const [open, setOpen] = useState<PayslipDto | null>(null);
  const payslips = useQuery({
    queryKey: hrKeys.list("payslips", { employeeId: employeeId ?? "", mine }),
    queryFn: () =>
      api.list<PayslipDto>("/payslips", {
        query: {
          ...(mine ? { mine: "true" } : { employeeId: employeeId ?? "" }),
          pageSize: 24,
          sort: "-period",
        },
      }),
  });
  if (payslips.isPending) return <PageSkeleton rows={2} />;
  if (payslips.isError)
    return <ErrorState error={payslips.error} onRetry={() => void payslips.refetch()} />;
  if (payslips.data.data.length === 0)
    return (
      <EmptyState
        icon={Banknote}
        title="No payslips yet"
        description={
          mine ? "Your payslip appears here once the month's payroll is approved." : "None yet."
        }
      />
    );
  return (
    <>
      <ul className="flex flex-col gap-2" aria-label={mine ? "My payslips" : "Payslips"}>
        {payslips.data.data.map((payslip) => (
          <li key={payslip.id}>
            <button
              type="button"
              onClick={() => setOpen(payslip)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border bg-card p-3 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="flex flex-col">
                <span className="font-medium">{periodLabel(payslip.period)}</span>
                <span className="text-muted-foreground">
                  {payslip.paidAt ? `Paid ${formatDate(payslip.paidAt)}` : "Not paid yet"}
                </span>
              </span>
              <Money value={paisa(payslip.netPaisa)} className="font-semibold" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={open !== null} onOpenChange={(value) => (value ? null : setOpen(null))}>
        <DialogContent className="md:max-w-3xl">
          {open ? (
            <PayslipDialog payslip={open} businessName={me.business.name} canAdjust={false} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
