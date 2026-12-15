"use client";

import {
  businessDateOf,
  FINAL_SETTLEMENT_STATUSES,
  paisa,
  SEPARATION_TYPES,
  uuidv7,
  type EmployeeAdvanceDto,
  type EmployeeListItemDto,
  type FinalSettlementDto,
  type FinalSettlementStatus,
  type Paisa,
  type SeparationType,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CheckCheck, DoorOpen, HandCoins, Plus, Printer, WalletCards } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { detailedError, MoneyAccountSelect } from "@/features/finance/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/format";
import { hrKeys, searchEmployees, useHrMutation } from "./api";
import { payslipSections, SEPARATION_LABELS, type PayslipSection } from "./payroll-model";
import { MakerApprovalNote, selfApprovalSuffix } from "@/features/workflow/self-approval";

// Advances (HRM-07) ----------------------------------------------------------------------------

const advanceColumns: ColumnDef<EmployeeAdvanceDto>[] = [
  {
    id: "date",
    header: "Given",
    cell: ({ row }) => formatDate(row.original.givenOn),
    meta: { label: "Given", sortField: "givenOn", csv: (advance) => advance.givenOn },
  },
  {
    id: "employee",
    header: "Employee",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.employee.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.employee.code}
        </span>
      </span>
    ),
    meta: { label: "Employee", csv: (advance) => advance.employee.name },
  },
  {
    id: "amount",
    header: "Given",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: { label: "Amount", align: "right", csv: (advance) => advance.amountPaisa / 100 },
  },
  {
    id: "monthly",
    header: "Each month",
    cell: ({ row }) => <Money value={paisa(row.original.monthlyRecoveryPaisa)} />,
    meta: {
      label: "Each month",
      align: "right",
      lowPriority: true,
      csv: (advance) => advance.monthlyRecoveryPaisa / 100,
    },
  },
  {
    id: "outstanding",
    header: "Still owed",
    cell: ({ row }) =>
      row.original.outstandingPaisa > 0 ? (
        <Money value={paisa(row.original.outstandingPaisa)} className="font-medium" />
      ) : (
        <Badge tone="success">Repaid</Badge>
      ),
    meta: { label: "Still owed", align: "right", csv: (advance) => advance.outstandingPaisa / 100 },
  },
];

/** HRM-07: salary advances and what is still to be recovered from payroll. */
export function AdvancesList() {
  const { can } = useSession();
  const [giving, setGiving] = useState(false);
  const screen = useListScreen<EmployeeAdvanceDto>({
    screen: "hr.advances",
    path: "/employee-advances",
    queryKey: (query) => hrKeys.list("advances", query),
    sort: "-givenOn",
    filters: { open: "true" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Salary advances"
        description="Money given ahead of salary, recovered from each payroll run until repaid."
        primaryAction={
          can("payroll.run") ? (
            <Button onClick={() => setGiving(true)}>
              <Plus aria-hidden />
              Give an advance
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={advanceColumns}
        getRowId={(advance) => advance.id}
        caption="Salary advances"
        exportName="advances"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "open",
                label: "Show",
                value: state.filters.open || "all",
                options: [
                  { value: "true", label: "Still being recovered" },
                  { value: "false", label: "Repaid" },
                  { value: "all", label: "Recovering or repaid" },
                ],
                onChange: (value) => update({ open: value === "all" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(advance) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{advance.employee.name}</span>
              <Money value={paisa(advance.amountPaisa)} className="shrink-0" />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(advance.givenOn)} · still owed{" "}
              <Money value={paisa(advance.outstandingPaisa)} className="text-inherit" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title="No advances"
            description="Advances given to staff appear here until they are repaid."
          />
        }
      />
      <Dialog open={giving} onOpenChange={setGiving}>
        <DialogContent>
          {giving ? <AdvanceForm onDone={() => setGiving(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function AdvanceForm({ onDone }: { onDone: () => void }) {
  const mutation = useHrMutation<EmployeeAdvanceDto>();
  const [id] = useState(uuidv7);
  const [employee, setEmployee] = useState<EmployeeListItemDto | null>(null);
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [monthly, setMonthly] = useState<Paisa | null>(null);
  const [accountId, setAccountId] = useState("");
  const [givenOn, setGivenOn] = useState(businessDateOf(new Date()));
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!employee) return setProblem("Choose the employee");
        if (amount === null || amount <= 0) return setProblem("Enter the amount");
        if (monthly === null || monthly <= 0) return setProblem("Enter what to recover each month");
        if (monthly > amount) return setProblem("The monthly recovery is more than the advance");
        if (!accountId) return setProblem("Choose where the money comes from");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/employee-advances",
            body: {
              id,
              employeeId: employee.id,
              givenOn,
              amountPaisa: amount,
              monthlyRecoveryPaisa: monthly,
              cashAccountId: accountId,
              note: note.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success(`Advance to ${employee.name} recorded`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Give an advance</DialogTitle>
        <DialogDescription>
          Paid now from the safe, bank or wallet; recovered from each payslip until repaid.
        </DialogDescription>
      </DialogHeader>
      <Field id="advance-employee" label="Employee" required>
        <EntityPicker<EmployeeListItemDto>
          id="advance-employee"
          value={employee}
          onChange={setEmployee}
          search={searchEmployees}
          getKey={(value) => value.id}
          renderOption={(value) => `${value.code} · ${value.name}`}
          renderValue={(value) => `${value.code} · ${value.name}`}
          placeholder="Search employees"
          queryKey={["hr", "employee-picker"]}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="advance-amount" label="Amount" required>
          <MoneyInput id="advance-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field id="advance-monthly" label="Recover each month" required>
          <MoneyInput id="advance-monthly" value={monthly} onChange={setMonthly} />
        </Field>
      </div>
      <Field id="advance-account" label="Paid from" required>
        <MoneyAccountSelect
          id="advance-account"
          branchId={employee?.branch.id}
          value={accountId}
          onChange={setAccountId}
        />
      </Field>
      <Field id="advance-date" label="Given on">
        <Input
          id="advance-date"
          type="date"
          value={givenOn}
          max={businessDateOf(new Date())}
          onChange={(event) => setGivenOn(event.target.value)}
        />
      </Field>
      <Field id="advance-note" label="Note">
        <Textarea
          id="advance-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Give advance
        </Button>
      </DialogFooter>
    </form>
  );
}

// Final settlements (HRM-10) ---------------------------------------------------------------------

const settlementRoute = (id: string) => `/hr/settlements/${id}`;

export const SETTLEMENT_STATUS_LABELS: Readonly<Record<FinalSettlementStatus, string>> = {
  draft: "Draft",
  approved: "Approved",
  paid: "Paid",
  cancelled: "Cancelled",
};

const SETTLEMENT_TONE: Readonly<Record<FinalSettlementStatus, Status>> = {
  draft: "draft",
  approved: "approved",
  paid: "completed",
  cancelled: "cancelled",
};

function SettlementStatus({ status }: { status: FinalSettlementStatus }) {
  return <StatusBadge status={SETTLEMENT_TONE[status]} label={SETTLEMENT_STATUS_LABELS[status]} />;
}

const settlementColumns: ColumnDef<FinalSettlementDto>[] = [
  {
    id: "employee",
    header: "Employee",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.employee.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.employee.code}
        </span>
      </span>
    ),
    meta: { label: "Employee", csv: (entry) => entry.employee.name },
  },
  {
    id: "type",
    header: "Reason",
    cell: ({ row }) => SEPARATION_LABELS[row.original.separationType],
    meta: { label: "Reason", csv: (entry) => SEPARATION_LABELS[entry.separationType] },
  },
  {
    id: "left",
    header: "Last day",
    cell: ({ row }) => formatDate(row.original.leftOn),
    meta: { label: "Last day", sortField: "leftOn", csv: (entry) => entry.leftOn },
  },
  {
    id: "net",
    header: "Net due",
    cell: ({ row }) => <Money value={paisa(row.original.netPaisa)} />,
    meta: { label: "Net due", align: "right", csv: (entry) => entry.netPaisa / 100 },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-col items-start gap-1">
        <SettlementStatus status={row.original.status} />
        {row.original.overdue ? <Badge tone="destructive">Late</Badge> : null}
      </span>
    ),
    meta: { label: "Status", csv: (entry) => SETTLEMENT_STATUS_LABELS[entry.status] },
  },
];

/** HRM-10: final dues of staff who leave — unpaid salary, leave, service benefit, notice. */
export function SettlementsList() {
  const router = useRouter();
  const { me, can } = useSession();
  const [creating, setCreating] = useState(false);
  const screen = useListScreen<FinalSettlementDto>({
    screen: "hr.settlements",
    path: "/final-settlements",
    queryKey: (query) => hrKeys.list("settlements", query),
    sort: "-leftOn",
    filters: { status: "", branchId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Final settlements"
        description="When someone leaves: salary not yet paid, leave not taken, the service benefit by the Labour Act, notice pay or shortfall, and advances still owed."
        primaryAction={
          can("payroll.run") ? (
            <Button onClick={() => setCreating(true)}>
              <DoorOpen aria-hidden />
              Settle someone leaving
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={settlementColumns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(settlementRoute(entry.id))}
        caption="Final settlements"
        exportName="final-settlements"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...FINAL_SETTLEMENT_STATUSES.map((value) => ({
                    value,
                    label: SETTLEMENT_STATUS_LABELS[value],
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
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{entry.employee.name}</span>
              <SettlementStatus status={entry.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {SEPARATION_LABELS[entry.separationType]} · last day {formatDate(entry.leftOn)} · net{" "}
              <Money value={paisa(entry.netPaisa)} className="text-inherit" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={DoorOpen}
            title="No final settlements"
            description="Settle someone's dues when they resign, retire or are let go."
          />
        }
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          {creating ? <SettlementForm onDone={() => setCreating(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SettlementForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const mutation = useHrMutation<FinalSettlementDto>();
  const [id] = useState(uuidv7);
  const [employee, setEmployee] = useState<EmployeeListItemDto | null>(null);
  const [type, setType] = useState<SeparationType>("resignation");
  const [leftOn, setLeftOn] = useState(businessDateOf(new Date()));
  const [noticeDays, setNoticeDays] = useState("0");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const noticeField =
    type === "termination"
      ? "noticePayDays"
      : type === "resignation"
        ? "noticeShortfallDays"
        : null;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!employee) return setProblem("Choose the employee");
        if (noticeField && !/^\d{1,3}$/.test(noticeDays.trim()))
          return setProblem("Notice days: a whole number");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/final-settlements",
            body: {
              id,
              employeeId: employee.id,
              separationType: type,
              leftOn,
              ...(noticeField ? { [noticeField]: Number(noticeDays) } : {}),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: (settlement) => {
              toast.success(`Dues of ${employee.name} worked out`);
              onDone();
              router.push(settlementRoute(settlement.id));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Settle someone leaving</DialogTitle>
        <DialogDescription>
          Works out the final dues as a draft; approving it records that the person has left.
        </DialogDescription>
      </DialogHeader>
      <Field id="settle-employee" label="Employee" required>
        <EntityPicker<EmployeeListItemDto>
          id="settle-employee"
          value={employee}
          onChange={setEmployee}
          search={searchEmployees}
          getKey={(value) => value.id}
          renderOption={(value) => `${value.code} · ${value.name}`}
          renderValue={(value) => `${value.code} · ${value.name}`}
          placeholder="Search employees"
          queryKey={["hr", "employee-picker"]}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="settle-type" label="Reason">
          <SelectControl
            id="settle-type"
            value={type}
            onChange={(value) => {
              setType(value as SeparationType);
              setNoticeDays("0");
            }}
            placeholder="Reason"
            options={SEPARATION_TYPES.map((value) => ({ value, label: SEPARATION_LABELS[value] }))}
          />
        </Field>
        <Field id="settle-left" label="Last day of work" required>
          <Input
            id="settle-left"
            type="date"
            value={leftOn}
            max={businessDateOf(new Date())}
            onChange={(event) => setLeftOn(event.target.value)}
          />
        </Field>
      </div>
      {noticeField ? (
        <Field
          id="settle-notice"
          label={
            type === "termination" ? "Days paid in place of notice" : "Days of notice not served"
          }
          hint={
            type === "termination"
              ? "Basic for each day of notice the business did not give (Labour Act §26)"
              : "Basic the worker owes for each day of notice not served (§27)"
          }
        >
          <Input
            id="settle-notice"
            inputMode="numeric"
            value={noticeDays}
            onChange={(event) => setNoticeDays(event.target.value)}
          />
        </Field>
      ) : null}
      <Field id="settle-note" label="Note">
        <Textarea
          id="settle-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Work out the dues
        </Button>
      </DialogFooter>
    </form>
  );
}

function Lines({ section, print = false }: { section: PayslipSection; print?: boolean }) {
  return (
    <table className="w-full text-sm">
      <caption className="pb-1 text-left font-semibold">{section.title}</caption>
      <tbody>
        {section.lines.length === 0 ? (
          <tr>
            <td className="py-0.5 text-muted-foreground">None</td>
            <td />
          </tr>
        ) : (
          section.lines.map((line) => (
            <tr key={line.key}>
              <td className="py-0.5 pr-3">{line.label}</td>
              <td className="py-0.5 text-right tabular-nums">
                <Money value={line.amountPaisa} className="text-inherit" />
              </td>
            </tr>
          ))
        )}
        <tr className={cn("border-t font-medium", print && "border-ink")}>
          <th scope="row" className="py-1 text-left font-medium">
            Total {section.title.toLowerCase()}
          </th>
          <td className="py-1 text-right tabular-nums">
            <Money value={section.totalPaisa} className="text-inherit" />
          </td>
        </tr>
      </tbody>
    </table>
  );
}

type SettlementDialog = "approve" | "cancel" | "pay" | null;

/** HRM-10/16: one final settlement — its lines, approval, payment and print. */
export function SettlementPage({ id }: { id: string }) {
  const { me, can } = useSession();
  const mutation = useHrMutation<FinalSettlementDto>();
  const [dialog, setDialog] = useState<SettlementDialog>(null);
  const settlement = useQuery({
    queryKey: hrKeys.one("settlements", id),
    queryFn: () => api.get<FinalSettlementDto>(`/final-settlements/${encodeURIComponent(id)}`),
  });
  const crumbs = [{ label: "Final settlements", href: "/hr/settlements" }];
  if (settlement.isPending || settlement.isError)
    return (
      <>
        <PageHeader title="Final settlement" breadcrumbs={crumbs} />
        {settlement.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={settlement.error} onRetry={() => void settlement.refetch()} />
        )}
      </>
    );
  const data = settlement.data;
  const sections = payslipSections(data.lines);
  const step = (path: "approve" | "cancel", done: string) =>
    mutation.mutate(
      { method: "post", path: `/final-settlements/${data.id}/${path}` },
      {
        onSuccess: () => {
          toast.success(done);
          setDialog(null);
        },
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  const body = (print: boolean) => (
    <div className={cn("flex flex-col gap-4", print && "bg-paper text-[10pt] text-ink")}>
      {print ? (
        <div className="flex flex-col">
          <span className="font-semibold">{me.business.name}</span>
          <span className="text-[13pt] font-bold">Final settlement</span>
          <span>
            {data.employee.name} ({data.employee.code}) · {SEPARATION_LABELS[data.separationType]} ·
            joined {formatDate(data.joinedOn)}, last day {formatDate(data.leftOn)} ·{" "}
            {data.serviceYears} completed year{data.serviceYears === 1 ? "" : "s"}
          </span>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Lines section={sections.earnings} print={print} />
        <Lines section={sections.deductions} print={print} />
      </div>
      <div
        className={cn(
          "flex flex-wrap items-baseline justify-between gap-2 rounded-md p-3",
          print ? "border border-ink" : "bg-muted",
        )}
      >
        <span className="font-semibold">Net due</span>
        <Money value={paisa(sections.netPaisa)} className="text-lg font-semibold text-inherit" />
      </div>
      {print ? (
        <div className="mt-10 flex justify-between text-[9pt]">
          <span className="border-t border-ink pt-1">For the business</span>
          <span className="border-t border-ink pt-1">Received by {data.employee.name}</span>
        </div>
      ) : null}
    </div>
  );
  return (
    <>
      <DocumentPage
        title={data.employee.name}
        breadcrumbs={[...crumbs, { label: data.employee.name }]}
        status={<SettlementStatus status={data.status} />}
        facts={[
          { label: "Reason", value: SEPARATION_LABELS[data.separationType] },
          { label: "Last day", value: formatDate(data.leftOn) },
          {
            label: "Service",
            value: `${data.serviceYears} year${data.serviceYears === 1 ? "" : "s"}`,
          },
          { label: "Net due", value: <Money value={paisa(data.netPaisa)} /> },
        ]}
        primaryAction={
          data.status === "draft" && can("payroll.approve") ? (
            <Button onClick={() => setDialog("approve")}>
              <CheckCheck aria-hidden />
              Approve
            </Button>
          ) : data.status === "approved" && can("payroll.approve") ? (
            <Button onClick={() => setDialog("pay")}>
              <WalletCards aria-hidden />
              Record payment
            </Button>
          ) : undefined
        }
        actions={[
          { label: "Print", icon: Printer, onSelect: () => window.print() },
          ...(data.status === "draft" && can("payroll.run")
            ? [
                {
                  label: "Cancel settlement",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setDialog("cancel"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "dues",
            label: "Dues",
            content: (
              <div className="flex flex-col gap-3">
                {data.status === "draft" && can("payroll.approve") ? (
                  <MakerApprovalNote me={me} makerId={data.createdBy?.id} what="settlement" />
                ) : null}
                {data.overdue && data.status !== "paid" && data.status !== "cancelled" ? (
                  <Alert tone="destructive" title="Final dues are late">
                    The law wants them paid by {formatDate(data.payByOn)}.
                  </Alert>
                ) : data.status !== "paid" && data.status !== "cancelled" ? (
                  <p className="text-sm text-muted-foreground">
                    Pay by {formatDate(data.payByOn)}.
                  </p>
                ) : null}
                {body(false)}
                {data.note ? <p className="text-sm">{data.note}</p> : null}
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
                    ["Joined", formatDate(data.joinedOn)],
                    ["Branch", `${data.branch.code} · ${data.branch.name}`],
                    [
                      "Worked out",
                      `${formatDateTime(data.createdAt)}${data.createdBy ? ` by ${data.createdBy.name}` : ""}`,
                    ],
                    [
                      "Approved",
                      data.approvedAt
                        ? `${formatDateTime(data.approvedAt)}${data.approvedBy ? ` by ${data.approvedBy.name}${selfApprovalSuffix(data.createdBy, data.approvedBy)}` : ""}`
                        : "—",
                    ],
                    [
                      "Paid",
                      data.paidAt
                        ? `${formatDateTime(data.paidAt)}${data.paymentRef ? ` · ${data.paymentRef}` : ""}`
                        : "—",
                    ],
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
        timeline={{ entityType: "final_settlement", entityId: data.id }}
      />
      <ConfirmDialog
        open={dialog === "approve"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title={`Approve ${data.employee.name}'s final settlement?`}
        description={
          <>
            Net due <Money value={paisa(data.netPaisa)} />. {data.employee.name} is recorded as
            having left on {formatDate(data.leftOn)}.
          </>
        }
        confirmLabel="Approve"
        pending={mutation.isPending}
        onConfirm={() => step("approve", "Final settlement approved")}
      />
      <ConfirmDialog
        open={dialog === "cancel"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title="Cancel this settlement?"
        description="The draft is dropped; the person stays employed."
        confirmLabel="Cancel settlement"
        destructive
        pending={mutation.isPending}
        onConfirm={() => step("cancel", "Settlement cancelled")}
      />
      <Dialog open={dialog === "pay"} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "pay" ? (
            <SettlementPayForm settlement={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <PrintRoot page="A4" margin="14mm">
        {body(true)}
      </PrintRoot>
    </>
  );
}

function SettlementPayForm({
  settlement,
  onDone,
}: {
  settlement: FinalSettlementDto;
  onDone: () => void;
}) {
  const mutation = useHrMutation<FinalSettlementDto>();
  const [accountId, setAccountId] = useState("");
  const [paidOn, setPaidOn] = useState(businessDateOf(new Date()));
  const [reference, setReference] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!accountId) return setProblem("Choose where the money leaves from");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/final-settlements/${settlement.id}/pay`,
            body: { cashAccountId: accountId, paidOn, reference: reference.trim() || null },
          },
          {
            onSuccess: () => {
              toast.success("Final dues paid");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Pay the final dues</DialogTitle>
        <DialogDescription>
          <Money value={paisa(settlement.netPaisa)} /> to {settlement.employee.name}.
        </DialogDescription>
      </DialogHeader>
      <Field id="settle-account" label="Paid from" required>
        <MoneyAccountSelect
          id="settle-account"
          branchId={settlement.branch.id}
          value={accountId}
          onChange={setAccountId}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="settle-paid" label="Paid on">
          <Input
            id="settle-paid"
            type="date"
            value={paidOn}
            max={businessDateOf(new Date())}
            onChange={(event) => setPaidOn(event.target.value)}
          />
        </Field>
        <Field id="settle-reference" label="Reference" hint="Optional">
          <Input
            id="settle-reference"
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
