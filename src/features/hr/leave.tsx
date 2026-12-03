"use client";

import {
  businessDateOf,
  leaveDays,
  LEAVE_REQUEST_STATUSES,
  uuidv7,
  type EmployeeListItemDto,
  type HolidayDto,
  type LeaveBalanceDto,
  type LeaveRequestDto,
  type LeaveRequestStatus,
  type LeaveTypeDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Ban,
  CalendarHeart,
  CalendarPlus,
  Check,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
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
import { detailedError } from "@/features/finance/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { hrKeys, useHrMutation } from "./api";

export const LEAVE_STATUS_LABELS: Readonly<Record<LeaveRequestStatus, string>> = {
  requested: "Waiting",
  approved: "Approved",
  rejected: "Turned down",
  cancelled: "Cancelled",
};

const LEAVE_TONE: Readonly<Record<LeaveRequestStatus, Status>> = {
  requested: "pending",
  approved: "approved",
  rejected: "rejected",
  cancelled: "cancelled",
};

export function LeaveStatusBadge({ status }: { status: LeaveRequestStatus }) {
  return <StatusBadge status={LEAVE_TONE[status]} label={LEAVE_STATUS_LABELS[status]} />;
}

export const daysText = (days: number) => `${days} day${days === 1 ? "" : "s"}`;

export function dateRange(fromDate: string, toDate: string) {
  return fromDate === toDate
    ? formatDate(fromDate)
    : `${formatDate(fromDate)} – ${formatDate(toDate)}`;
}

export function useLeaveTypes(status: "active" | "all" = "active") {
  return useQuery({
    queryKey: hrKeys.list("leave-types", { status }),
    queryFn: () => api.get<LeaveTypeDto[]>("/leave-types", { query: { status } }),
    staleTime: 60_000,
  });
}

/** Holidays of the years a request spans (left out of its days). */
function useHolidaySet(fromDate: string, toDate: string, branchId?: string) {
  const years = [...new Set([fromDate.slice(0, 4), toDate.slice(0, 4)])].filter(Boolean);
  const holidays = useQuery({
    queryKey: hrKeys.list("holidays", { years, branchId: branchId ?? "" }),
    queryFn: async () =>
      (
        await Promise.all(
          years.map((year) =>
            api.get<HolidayDto[]>("/holidays", {
              query: { year, ...(branchId ? { branchId } : {}) },
            }),
          ),
        )
      ).flat(),
    enabled: years.length > 0,
    staleTime: 300_000,
  });
  return new Set((holidays.data ?? []).map((holiday) => holiday.date));
}

const searchEmployees = async (q: string) =>
  (
    await api.list<EmployeeListItemDto>("/employees", {
      query: { q, status: "current", pageSize: 20, sort: "name" },
    })
  ).data;

/** HRM-05: leave asked for and decided. `mine` shows only the signed-in person's own. */
export function LeaveRequestsList({ mine = false }: { mine?: boolean }) {
  const { me, can } = useSession();
  const approver = can("leave.approve") && !mine;
  const mutation = useHrMutation<LeaveRequestDto>();
  const [asking, setAsking] = useState(false);
  const [deciding, setDeciding] = useState<LeaveRequestDto | null>(null);
  const [cancelling, setCancelling] = useState<LeaveRequestDto | null>(null);
  const screen = useListScreen<LeaveRequestDto>({
    screen: mine ? "hr.my-leave" : "hr.leave",
    path: "/leave",
    queryKey: (query) => hrKeys.list("leave", { ...query, mine }),
    sort: "-fromDate",
    filters: { status: mine ? "" : "requested", branchId: "", mine: mine ? "true" : "false" },
  });
  const { state, update } = screen;
  const canCancel = (request: LeaveRequestDto) =>
    (request.status === "requested" || request.status === "approved") &&
    (approver || mine) &&
    request.fromDate > businessDateOf(new Date());
  const actionsOf = (request: LeaveRequestDto) => (
    <span className="flex flex-wrap gap-1">
      {approver && request.status === "requested" ? (
        <Button
          size="sm"
          variant="outline"
          onClick={(event) => {
            event.stopPropagation();
            setDeciding(request);
          }}
          aria-label={`Decide ${request.employee.name}, ${dateRange(request.fromDate, request.toDate)}`}
        >
          <Check aria-hidden />
          Decide
        </Button>
      ) : null}
      {canCancel(request) ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={(event) => {
            event.stopPropagation();
            setCancelling(request);
          }}
          aria-label={`Cancel ${request.employee.name}, ${dateRange(request.fromDate, request.toDate)}`}
        >
          <Ban aria-hidden />
          Cancel
        </Button>
      ) : null}
    </span>
  );
  const columns: ColumnDef<LeaveRequestDto>[] = [
    ...(mine
      ? []
      : [
          {
            id: "employee",
            header: "Employee",
            cell: ({ row }: { row: { original: LeaveRequestDto } }) => (
              <span className="flex flex-col">
                <span className="font-medium">{row.original.employee.name}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {row.original.employee.code}
                </span>
              </span>
            ),
            meta: {
              label: "Employee",
              csv: (request: LeaveRequestDto) => request.employee.name,
            },
          } satisfies ColumnDef<LeaveRequestDto>,
        ]),
    {
      id: "type",
      header: "Leave",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.leaveType.name}</span>
          {row.original.leaveType.isPaid ? null : (
            <span className="text-xs text-muted-foreground">Unpaid</span>
          )}
        </span>
      ),
      meta: { label: "Leave", csv: (request) => request.leaveType.name },
    },
    {
      id: "dates",
      header: "Dates",
      cell: ({ row }) => dateRange(row.original.fromDate, row.original.toDate),
      meta: {
        label: "Dates",
        sortField: "fromDate",
        csv: (request) => `${request.fromDate} to ${request.toDate}`,
      },
    },
    {
      id: "days",
      header: "Days",
      cell: ({ row }) => row.original.days,
      meta: { label: "Days", align: "right", csv: (request) => request.days },
    },
    {
      id: "reason",
      header: "Reason",
      cell: ({ row }) => row.original.reason ?? "—",
      meta: { label: "Reason", lowPriority: true, csv: (request) => request.reason ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <span className="flex flex-col gap-1">
          <LeaveStatusBadge status={row.original.status} />
          {row.original.decisionNote ? (
            <span className="text-xs text-muted-foreground">{row.original.decisionNote}</span>
          ) : null}
        </span>
      ),
      meta: { label: "Status", csv: (request) => LEAVE_STATUS_LABELS[request.status] },
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => actionsOf(row.original),
      enableHiding: false,
      meta: { label: "Actions" },
    },
  ];
  return (
    <>
      <PageHeader
        title={mine ? "My leave" : "Leave"}
        description={
          mine
            ? "Ask for leave and see what was decided."
            : "Leave asked for by staff, waiting for a decision, and every request decided."
        }
        primaryAction={
          <Button onClick={() => setAsking(true)}>
            <CalendarPlus aria-hidden />
            {mine ? "Ask for leave" : "Record leave"}
          </Button>
        }
      />
      {mine ? (
        <div className="mb-6">
          <LeaveBalances employeeId="me" />
        </div>
      ) : null}
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(request) => request.id}
        onOpen={(request) => {
          if (approver && request.status === "requested") setDeciding(request);
          else if (canCancel(request)) setCancelling(request);
        }}
        caption={mine ? "My leave" : "Leave requests"}
        exportName="leave"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...LEAVE_REQUEST_STATUSES.map((value) => ({
                    value,
                    label: LEAVE_STATUS_LABELS[value],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              ...(mine
                ? []
                : [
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
                      onChange: (value: string) =>
                        update({ branchId: value === "any" ? "" : value }),
                    },
                  ]),
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(request) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">
                {mine ? request.leaveType.name : request.employee.name}
              </span>
              <LeaveStatusBadge status={request.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {mine ? "" : `${request.leaveType.name} · `}
              {dateRange(request.fromDate, request.toDate)} · {daysText(request.days)}
            </span>
            {approver && request.status === "requested" ? (
              <span className="text-sm font-medium text-primary">Tap to decide</span>
            ) : canCancel(request) ? (
              <span className="text-sm text-muted-foreground">Tap to cancel</span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={CalendarHeart}
            title={mine ? "No leave yet" : "No leave requests"}
            description={
              mine ? "Ask for leave and your manager decides." : "Nothing matches these filters."
            }
          />
        }
      />
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          {asking ? <LeaveForm mine={mine} onDone={() => setAsking(false)} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={deciding !== null} onOpenChange={(open) => (open ? null : setDeciding(null))}>
        <DialogContent>
          {deciding ? (
            <DecideForm key={deciding.id} request={deciding} onDone={() => setDeciding(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => (open ? null : setCancelling(null))}
        title="Cancel this leave?"
        description={
          cancelling
            ? `${cancelling.employee.name}: ${cancelling.leaveType.name}, ${dateRange(cancelling.fromDate, cancelling.toDate)}. The days go back to the balance.`
            : ""
        }
        confirmLabel="Cancel leave"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          cancelling &&
          mutation.mutate(
            { method: "post", path: `/leave/${cancelling.id}/cancel` },
            {
              onSuccess: () => {
                toast.success("Leave cancelled");
                setCancelling(null);
              },
              onError: (failure) => toast.error(detailedError(failure)),
            },
          )
        }
      />
    </>
  );
}

export function LeaveForm({ mine, onDone }: { mine: boolean; onDone: () => void }) {
  const mutation = useHrMutation<LeaveRequestDto>();
  const types = useLeaveTypes();
  const [id] = useState(uuidv7);
  const [employee, setEmployee] = useState<EmployeeListItemDto | null>(null);
  const [typeId, setTypeId] = useState("");
  const [fromDate, setFromDate] = useState(businessDateOf(new Date()));
  const [toDate, setToDate] = useState(businessDateOf(new Date()));
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const holidays = useHolidaySet(fromDate, toDate, employee?.branch.id);
  const days = toDate >= fromDate ? leaveDays(fromDate, toDate, holidays, halfDay) : 0;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mine && !employee) return setProblem("Choose the employee");
        if (!typeId) return setProblem("Choose the kind of leave");
        if (toDate < fromDate) return setProblem("It ends before it starts");
        if (days === 0) return setProblem("Those days are all holidays");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/leave",
            body: {
              id,
              ...(mine || !employee ? {} : { employeeId: employee.id }),
              leaveTypeId: typeId,
              fromDate,
              toDate: halfDay ? fromDate : toDate,
              halfDay,
              reason: reason.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success(mine ? "Leave asked for" : "Leave recorded");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{mine ? "Ask for leave" : "Record leave"}</DialogTitle>
        <DialogDescription>
          Holidays in the dates are not counted, nor rostered days off where the branch says so.{" "}
          {mine ? "Your manager decides." : ""}
        </DialogDescription>
      </DialogHeader>
      {mine ? null : (
        <Field id="leave-employee" label="Employee" required>
          <EntityPicker<EmployeeListItemDto>
            id="leave-employee"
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
      )}
      <Field id="leave-type" label="Kind of leave" required>
        <SelectControl
          id="leave-type"
          value={typeId}
          onChange={setTypeId}
          placeholder={types.isPending ? "Loading…" : "Choose"}
          options={(types.data ?? []).map((type) => ({
            value: type.id,
            label: `${type.name}${type.isPaid ? "" : " (unpaid)"}`,
          }))}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="leave-from" label="From" required>
          <Input
            id="leave-from"
            type="date"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              if (toDate < event.target.value || halfDay) setToDate(event.target.value);
            }}
          />
        </Field>
        <Field id="leave-to" label="To" required>
          <Input
            id="leave-to"
            type="date"
            value={halfDay ? fromDate : toDate}
            min={fromDate}
            disabled={halfDay}
            onChange={(event) => setToDate(event.target.value)}
          />
        </Field>
      </div>
      <SwitchRow
        id="leave-half"
        label="Half a day"
        description="Only for a single day."
        checked={halfDay}
        onCheckedChange={(checked) => {
          setHalfDay(checked);
          if (checked) setToDate(fromDate);
        }}
      />
      <p className="text-sm" aria-live="polite">
        Counts as <span className="font-medium">{daysText(days)}</span>, less any rostered weekly
        day off when the branch skips them (Settings → Operating rules).
      </p>
      <Field id="leave-reason" label="Reason">
        <Textarea
          id="leave-reason"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mine ? "Ask" : "Record leave"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DecideForm({ request, onDone }: { request: LeaveRequestDto; onDone: () => void }) {
  const mutation = useHrMutation<LeaveRequestDto>();
  const [note, setNote] = useState("");
  const decide = (decision: "approve" | "reject") =>
    mutation.mutate(
      {
        method: "post",
        path: `/leave/${request.id}/decide`,
        body: { decision, note: note.trim() || null },
      },
      {
        onSuccess: () => {
          toast.success(decision === "approve" ? "Leave approved" : "Leave turned down");
          onDone();
        },
      },
    );
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{request.employee.name}</DialogTitle>
        <DialogDescription>
          {request.leaveType.name}, {dateRange(request.fromDate, request.toDate)} ·{" "}
          {daysText(request.days)}. Asked {formatDateTime(request.requestedAt)}.
        </DialogDescription>
      </DialogHeader>
      {request.reason ? <p className="text-sm">“{request.reason}”</p> : null}
      <LeaveBalances employeeId={request.employee.id} compact />
      <Field id="decide-note" label="Note" hint="Shown to the employee">
        <Textarea
          id="decide-note"
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.isError ? detailedError(mutation.error) : null} />
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => decide("reject")}
          disabled={mutation.isPending}
        >
          <X aria-hidden />
          Turn down
        </Button>
        <Button
          type="button"
          onClick={() => decide("approve")}
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          <Check aria-hidden />
          Approve
        </Button>
      </DialogFooter>
    </div>
  );
}

/** HRM-05: entitled, taken, waiting and left of each kind of leave this year. */
export function LeaveBalances({
  employeeId,
  compact = false,
}: {
  employeeId: string;
  compact?: boolean;
}) {
  const year = Number(businessDateOf(new Date()).slice(0, 4));
  const balances = useQuery({
    queryKey: hrKeys.list("leave-balances", { employeeId, year }),
    queryFn: () => api.get<LeaveBalanceDto[]>("/leave/balances", { query: { employeeId, year } }),
  });
  if (balances.isPending) return <PageSkeleton rows={2} />;
  if (balances.isError)
    return <ErrorState error={balances.error} onRetry={() => void balances.refetch()} />;
  if (balances.data.length === 0)
    return compact ? null : (
      <EmptyState
        icon={CalendarHeart}
        title="No leave set up"
        description="Kinds of leave and their days per year are set under Leave."
      />
    );
  return (
    <ul
      className={
        compact ? "grid grid-cols-2 gap-2 text-sm" : "grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      }
      aria-label={`Leave balance ${year}`}
    >
      {balances.data.map((balance) => (
        <li key={balance.leaveType.id} className="rounded-md border p-3">
          <span className="block text-sm text-muted-foreground">{balance.leaveType.name}</span>
          <span className={compact ? "font-medium" : "text-xl font-semibold"}>
            {balance.availableDays}
          </span>{" "}
          <span className="text-sm text-muted-foreground">of {balance.entitledDays} left</span>
          {compact ? null : (
            <span className="block text-xs text-muted-foreground">
              {balance.takenDays} taken
              {balance.pendingDays > 0 ? ` · ${balance.pendingDays} waiting` : ""}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** HRM-05: the kinds of leave and their yearly days (Bangladesh Labour Act defaults). */
export function LeaveTypesScreen() {
  const { can } = useSession();
  const manage = can("leave.approve");
  const types = useLeaveTypes("all");
  const mutation = useHrMutation<LeaveTypeDto>();
  const [editing, setEditing] = useState<LeaveTypeDto | "new" | null>(null);
  const toggle = (type: LeaveTypeDto) =>
    mutation.mutate(
      { method: "patch", path: `/leave-types/${type.id}`, body: { isActive: !type.isActive } },
      {
        onSuccess: () =>
          toast.success(type.isActive ? `${type.name} stopped` : `${type.name} in use`),
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  return (
    <>
      <PageHeader
        title="Kinds of leave"
        description="Casual, sick, annual (earned), maternity and others, with the days each person gets a year."
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              New kind
            </Button>
          ) : undefined
        }
      />
      {types.isPending ? (
        <PageSkeleton rows={4} />
      ) : types.isError ? (
        <ErrorState error={types.error} onRetry={() => void types.refetch()} />
      ) : types.data.length === 0 ? (
        <EmptyState icon={CalendarHeart} title="No kinds of leave" description="Add the first." />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Kinds of leave">
          {types.data.map((type) => (
            <li key={type.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
              <span className="min-w-0 flex-1 basis-48">
                <span className="font-medium">{type.name}</span>{" "}
                <span className="font-mono text-xs text-muted-foreground">{type.code}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {type.isPaid ? null : <Badge tone="neutral">Unpaid</Badge>}
                  {type.isStatutory ? <Badge tone="info">By law</Badge> : null}
                  {type.carryForward ? <Badge tone="neutral">Carries forward</Badge> : null}
                  {type.isActive ? null : <Badge tone="neutral">Stopped</Badge>}
                </span>
              </span>
              <span className="whitespace-nowrap font-medium">{type.daysPerYear} days a year</span>
              {manage ? (
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(type)}
                    aria-label={`Change ${type.name}`}
                  >
                    <Pencil aria-hidden />
                    Change
                  </Button>
                  {type.isStatutory ? null : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => toggle(type)}
                      disabled={mutation.isPending}
                      aria-label={`${type.isActive ? "Stop" : "Restart"} ${type.name}`}
                    >
                      {type.isActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                      {type.isActive ? "Stop" : "Restart"}
                    </Button>
                  )}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <LeaveTypeForm
              key={editing === "new" ? "new" : editing.id}
              type={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LeaveTypeForm({ type, onDone }: { type: LeaveTypeDto | null; onDone: () => void }) {
  const mutation = useHrMutation<LeaveTypeDto>();
  const [id] = useState(uuidv7);
  const [code, setCode] = useState(type?.code ?? "");
  const [name, setName] = useState(type?.name ?? "");
  const [days, setDays] = useState(type ? String(type.daysPerYear) : "");
  const [isPaid, setPaid] = useState(type?.isPaid ?? true);
  const [carryForward, setCarry] = useState(type?.carryForward ?? false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!type && !/^[A-Za-z]{2,8}$/.test(code.trim())) return setProblem("Code: 2–8 letters");
        if (name.trim() === "") return setProblem("Name the kind of leave");
        if (!/^\d{1,3}$/.test(days.trim()) || Number(days) > 366)
          return setProblem("Days a year: a whole number up to 366");
        setProblem(null);
        const fields = { name: name.trim(), daysPerYear: Number(days), isPaid, carryForward };
        mutation.mutate(
          type
            ? { method: "patch", path: `/leave-types/${type.id}`, body: fields }
            : {
                method: "post",
                path: "/leave-types",
                body: { id, code: code.trim().toUpperCase(), ...fields },
              },
          {
            onSuccess: () => {
              toast.success(type ? `${fields.name} saved` : `${fields.name} added`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{type ? `Change ${type.name}` : "New kind of leave"}</DialogTitle>
        <DialogDescription>
          A change to the days applies to this year&apos;s balances.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="type-code"
          label="Code"
          required={!type}
          hint={type ? "Cannot change." : "e.g. CL"}
        >
          <Input
            id="type-code"
            value={code}
            maxLength={8}
            className="font-mono uppercase"
            disabled={type !== null}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
        </Field>
        <Field id="type-days" label="Days a year" required>
          <Input
            id="type-days"
            inputMode="numeric"
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
        </Field>
      </div>
      <Field id="type-name" label="Name" required>
        <Input
          id="type-name"
          value={name}
          maxLength={60}
          placeholder="e.g. Casual leave"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <SwitchRow
        id="type-paid"
        label="Paid"
        description="Unpaid leave is deducted in payroll."
        checked={isPaid}
        onCheckedChange={setPaid}
      />
      <SwitchRow
        id="type-carry"
        label="Carries forward"
        description="Days not taken move to next year (earned leave)."
        checked={carryForward}
        onCheckedChange={setCarry}
      />
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {type ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** HRM-05: public holidays and branch holidays of a year. */
export function HolidaysScreen() {
  const { me, can } = useSession();
  const manage = can("leave.approve");
  const thisYear = Number(businessDateOf(new Date()).slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const mutation = useHrMutation<HolidayDto>();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<HolidayDto | null>(null);
  const holidays = useQuery({
    queryKey: hrKeys.list("holidays", { year }),
    queryFn: () => api.get<HolidayDto[]>("/holidays", { query: { year } }),
  });
  const rows = [...(holidays.data ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <PageHeader
        title="Holidays"
        description="Days the shops close or staff are off: left out of leave and marked on the roster."
        primaryAction={
          manage ? (
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden />
              Add a holiday
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 w-full sm:w-40">
        <SelectControl
          id="holiday-year"
          ariaLabel="Year"
          value={String(year)}
          onChange={(value) => setYear(Number(value))}
          placeholder="Year"
          options={[thisYear - 1, thisYear, thisYear + 1].map((value) => ({
            value: String(value),
            label: String(value),
          }))}
        />
      </div>
      {holidays.isPending ? (
        <PageSkeleton rows={4} />
      ) : holidays.isError ? (
        <ErrorState error={holidays.error} onRetry={() => void holidays.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={CalendarHeart}
          title={`No holidays in ${year}`}
          description="Add the government holidays and any branch closures."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label={`Holidays ${year}`}>
          {rows.map((holiday) => (
            <li
              key={holiday.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm"
            >
              <span className="w-32 shrink-0 font-medium">{formatDate(holiday.date)}</span>
              <span className="min-w-0 flex-1 basis-40">
                {holiday.name}
                <span className="block text-xs text-muted-foreground">
                  {holiday.branch ? `${holiday.branch.code} only` : "Every branch"}
                </span>
              </span>
              {manage ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setRemoving(holiday)}
                  aria-label={`Remove ${holiday.name}`}
                >
                  <Trash2 aria-hidden />
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          {adding ? (
            <HolidayForm year={year} branches={me.branches} onDone={() => setAdding(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? null : setRemoving(null))}
        title={`Remove ${removing?.name ?? "the holiday"}?`}
        description="Leave already decided keeps its days."
        confirmLabel="Remove"
        destructive
        pending={mutation.isPending}
        onConfirm={() =>
          removing &&
          mutation.mutate(
            { method: "delete", path: `/holidays/${removing.id}` },
            {
              onSuccess: () => {
                toast.success(`${removing.name} removed`);
                setRemoving(null);
              },
              onError: (failure) => toast.error(detailedError(failure)),
            },
          )
        }
      />
    </>
  );
}

function HolidayForm({
  year,
  branches,
  onDone,
}: {
  year: number;
  branches: readonly { id: string; code: string; name: string }[];
  onDone: () => void;
}) {
  const mutation = useHrMutation<HolidayDto>();
  const [id] = useState(uuidv7);
  const today = businessDateOf(new Date());
  const [date, setDate] = useState(today.startsWith(String(year)) ? today : `${year}-01-01`);
  const [name, setName] = useState("");
  const [branchId, setBranchId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() === "") return setProblem("Name the holiday");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/holidays",
            body: { id, date, name: name.trim(), branchId: branchId || null },
          },
          {
            onSuccess: () => {
              toast.success(`${name.trim()} added`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Add a holiday</DialogTitle>
        <DialogDescription>For every branch, or one branch&apos;s closure.</DialogDescription>
      </DialogHeader>
      <Field id="holiday-date" label="Date" required>
        <Input
          id="holiday-date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </Field>
      <Field id="holiday-name" label="Name" required>
        <Input
          id="holiday-name"
          value={name}
          maxLength={80}
          placeholder="e.g. Victory Day"
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field id="holiday-branch" label="Branch">
        <SelectControl
          id="holiday-branch"
          value={branchId}
          onChange={setBranchId}
          placeholder="Every branch"
          noneLabel="Every branch"
          options={branches.map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Add holiday
        </Button>
      </DialogFooter>
    </form>
  );
}
