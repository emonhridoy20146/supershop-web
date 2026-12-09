"use client";

import {
  ATTENDANCE_STATUSES,
  businessDateOf,
  businessDateStart,
  type AttendanceDto,
  type AttendanceImportResultDto,
  type AttendanceSource,
  type AttendanceStatus,
  type EmployeeListItemDto,
  MAX_IMPORT_FILE_BYTES,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCheck, ClipboardCheck, FileUp, PenLine, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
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
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { fileSizeProblem } from "@/lib/file-limits";
import { api } from "@/lib/api";
import { formatDate, formatTime } from "@/lib/format";
import { hrKeys, useHrMutation } from "./api";
import { hoursText } from "./roster-model";

export const ATTENDANCE_STATUS_LABELS: Readonly<Record<AttendanceStatus, string>> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  on_leave: "On leave",
  holiday: "Holiday",
  pending: "Waiting for approval",
};

const STATUS_TONE: Readonly<Record<AttendanceStatus, Status>> = {
  present: "active",
  late: "pending",
  absent: "rejected",
  on_leave: "inactive",
  holiday: "inactive",
  pending: "draft",
};

export const SOURCE_LABELS: Readonly<Record<AttendanceSource, string>> = {
  pos: "Till",
  phone: "Phone",
  device: "Device",
  manual: "Entered by hand",
};

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  return <StatusBadge status={STATUS_TONE[status]} label={ATTENDANCE_STATUS_LABELS[status]} />;
}

/** "09:00" in Dhaka on a business date, as the instant the API takes. */
export function instantOn(workDate: string, time: string): string {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return new Date(
    businessDateStart(workDate).getTime() + (hours * 60 + minutes) * 60_000,
  ).toISOString();
}

const searchEmployees = async (q: string) =>
  (
    await api.list<EmployeeListItemDto>("/employees", {
      query: { q, status: "current", pageSize: 20, sort: "name" },
    })
  ).data;

/** HRM-04 / INT-07: who came, when, late or overtime, and corrections to approve. */
export function AttendanceList() {
  const { me, can } = useSession();
  const approve = can("attendance.approve");
  const mutation = useHrMutation<AttendanceDto>();
  const [dialog, setDialog] = useState<"manual" | "import" | null>(null);
  const [approving, setApproving] = useState<AttendanceDto | null>(null);
  const screen = useListScreen<AttendanceDto>({
    screen: "hr.attendance",
    path: "/attendance",
    queryKey: (query) => hrKeys.list("attendance", query),
    sort: "-workDate",
    filters: { branchId: "", status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<AttendanceDto>[] = [
    {
      id: "date",
      header: "Date",
      cell: ({ row }) => formatDate(row.original.workDate),
      meta: { label: "Date", sortField: "workDate", csv: (entry) => entry.workDate },
    },
    {
      id: "employee",
      header: "Employee",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="font-medium">{row.original.employee.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.employee.code} · {row.original.branch.code}
          </span>
        </span>
      ),
      meta: { label: "Employee", csv: (entry) => `${entry.employee.code} ${entry.employee.name}` },
    },
    {
      id: "in",
      header: "In",
      cell: ({ row }) => (row.original.clockIn ? formatTime(row.original.clockIn) : "—"),
      meta: { label: "In", csv: (entry) => entry.clockIn ?? "" },
    },
    {
      id: "out",
      header: "Out",
      cell: ({ row }) => (row.original.clockOut ? formatTime(row.original.clockOut) : "—"),
      meta: { label: "Out", csv: (entry) => entry.clockOut ?? "" },
    },
    {
      id: "late",
      header: "Late",
      cell: ({ row }) => (row.original.lateMinutes > 0 ? hoursText(row.original.lateMinutes) : "—"),
      meta: { label: "Late", align: "right", csv: (entry) => entry.lateMinutes },
    },
    {
      id: "overtime",
      header: "Overtime",
      cell: ({ row }) =>
        row.original.overtimeMinutes > 0 ? hoursText(row.original.overtimeMinutes) : "—",
      meta: {
        label: "Overtime",
        align: "right",
        lowPriority: true,
        csv: (entry) => entry.overtimeMinutes,
      },
    },
    {
      id: "source",
      header: "From",
      cell: ({ row }) => SOURCE_LABELS[row.original.source],
      meta: { label: "From", lowPriority: true, csv: (entry) => SOURCE_LABELS[entry.source] },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <AttendanceStatusBadge status={row.original.status} />
          {approve && row.original.status === "pending" ? (
            <Button
              size="sm"
              variant="outline"
              onClick={(event) => {
                event.stopPropagation();
                approveOne(row.original);
              }}
              disabled={mutation.isPending}
              aria-label={`Approve ${row.original.employee.name}, ${formatDate(row.original.workDate)}`}
            >
              <CheckCheck aria-hidden />
              Approve
            </Button>
          ) : null}
        </span>
      ),
      meta: { label: "Status", csv: (entry) => ATTENDANCE_STATUS_LABELS[entry.status] },
    },
  ];
  function approveOne(entry: AttendanceDto) {
    mutation.mutate(
      { method: "post", path: `/attendance/${entry.id}/approve` },
      {
        onSuccess: () =>
          toast.success(`${entry.employee.name}, ${formatDate(entry.workDate)} approved`),
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  }
  return (
    <>
      <PageHeader
        title="Attendance"
        description="Clock-ins from the till, phones and the attendance device, with lateness against the roster and overtime. Phone clock-ins outside the branch and hand-entered days wait for approval."
        primaryAction={
          approve ? (
            <Button onClick={() => setDialog("manual")}>
              <PenLine aria-hidden />
              Enter a day
            </Button>
          ) : undefined
        }
        actions={
          approve
            ? [
                {
                  label: "Import from the device",
                  icon: Upload,
                  onSelect: () => setDialog("import"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => {
          if (approve && entry.status === "pending") setApproving(entry);
        }}
        caption="Attendance"
        exportName="attendance"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Name or code",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...ATTENDANCE_STATUSES.map((value) => ({
                    value,
                    label: ATTENDANCE_STATUS_LABELS[value],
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
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{entry.employee.name}</span>
              <AttendanceStatusBadge status={entry.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.workDate)} · {entry.clockIn ? formatTime(entry.clockIn) : "—"} to{" "}
              {entry.clockOut ? formatTime(entry.clockOut) : "—"}
              {entry.lateMinutes > 0 ? ` · ${hoursText(entry.lateMinutes)} late` : ""}
            </span>
            {approve && entry.status === "pending" ? (
              <span className="text-sm font-medium text-primary">Tap to approve</span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={ClipboardCheck}
            title="No attendance"
            description="Days appear as staff clock in, or when a device export is imported."
          />
        }
      />
      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(open) => (open ? null : setApproving(null))}
        title={approving ? `Approve ${approving.employee.name}?` : "Approve?"}
        description={
          approving
            ? `${formatDate(approving.workDate)}: ${approving.clockIn ? formatTime(approving.clockIn) : "—"} to ${approving.clockOut ? formatTime(approving.clockOut) : "—"}${approving.note ? ` · ${approving.note}` : ""}`
            : ""
        }
        confirmLabel="Approve"
        pending={mutation.isPending}
        onConfirm={() => {
          if (approving) approveOne(approving);
          setApproving(null);
        }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "manual" ? (
            <ManualForm onDone={() => setDialog(null)} />
          ) : dialog === "import" ? (
            <ImportForm onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ManualForm({ onDone }: { onDone: () => void }) {
  const mutation = useHrMutation<AttendanceDto>();
  const [employee, setEmployee] = useState<EmployeeListItemDto | null>(null);
  const [workDate, setWorkDate] = useState(businessDateOf(new Date()));
  const [status, setStatus] = useState<"present" | "late" | "absent" | "auto">("auto");
  const [clockIn, setClockIn] = useState("09:00");
  const [clockOut, setClockOut] = useState("17:00");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const absent = status === "absent";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!employee) return setProblem("Choose the employee");
        if (note.trim() === "") return setProblem("Say why it is entered by hand");
        if (!absent && clockIn && clockOut && clockOut <= clockIn)
          return setProblem("The clock-out is before the clock-in");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/attendance/manual",
            body: {
              employeeId: employee.id,
              workDate,
              clockIn: absent || !clockIn ? null : instantOn(workDate, clockIn),
              clockOut: absent || !clockOut ? null : instantOn(workDate, clockOut),
              ...(status === "auto" ? {} : { status }),
              note: note.trim(),
            },
          },
          {
            onSuccess: () => {
              toast.success(`${employee.name}, ${formatDate(workDate)} entered`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Enter a day by hand</DialogTitle>
        <DialogDescription>
          For a forgotten clock-in or a device fault. The audit log keeps who entered it and why.
        </DialogDescription>
      </DialogHeader>
      <Field id="manual-employee" label="Employee" required>
        <EntityPicker<EmployeeListItemDto>
          id="manual-employee"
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
        <Field id="manual-date" label="Date" required>
          <Input
            id="manual-date"
            type="date"
            value={workDate}
            max={businessDateOf(new Date())}
            onChange={(event) => setWorkDate(event.target.value)}
          />
        </Field>
        <Field id="manual-status" label="Status" hint="Worked out from the roster when left">
          <SelectControl
            id="manual-status"
            value={status}
            onChange={(value) => setStatus(value as typeof status)}
            placeholder="Status"
            options={[
              { value: "auto", label: "From the roster" },
              { value: "present", label: "Present" },
              { value: "late", label: "Late" },
              { value: "absent", label: "Absent" },
            ]}
          />
        </Field>
      </div>
      {absent ? null : (
        <div className="grid grid-cols-2 gap-3">
          <Field id="manual-in" label="In">
            <Input
              id="manual-in"
              type="time"
              value={clockIn}
              onChange={(event) => setClockIn(event.target.value)}
            />
          </Field>
          <Field id="manual-out" label="Out">
            <Input
              id="manual-out"
              type="time"
              value={clockOut}
              onChange={(event) => setClockOut(event.target.value)}
            />
          </Field>
        </div>
      )}
      <Field id="manual-note" label="Why" required>
        <Textarea
          id="manual-note"
          value={note}
          maxLength={300}
          placeholder="e.g. Device was off in the morning"
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Save day
        </Button>
      </DialogFooter>
    </form>
  );
}

/** INT-07: a biometric device export (CSV or Excel). */
function ImportForm({ onDone }: { onDone: () => void }) {
  const { me, activeBranch } = useSession();
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [tooLarge, setTooLarge] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set("branchId", branchId);
      if (file) form.set("file", file);
      return api.upload<AttendanceImportResultDto>("/attendance/import", form);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: hrKeys.all }),
  });
  const result = upload.data;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        // Said before the upload starts, not after a long wait for the API to refuse it.
        const problem = fileSizeProblem(file, MAX_IMPORT_FILE_BYTES);
        setTooLarge(problem);
        if (file && branchId && !problem) upload.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Import from the attendance device</DialogTitle>
        <DialogDescription>
          The device&apos;s export (CSV or Excel) with each person&apos;s code and punch times. The
          first punch of a day is the clock-in and the last the clock-out; approved corrections
          stay.
        </DialogDescription>
      </DialogHeader>
      <Field id="import-branch" label="Branch">
        <SelectControl
          id="import-branch"
          value={branchId}
          onChange={setBranchId}
          placeholder="Choose the branch"
          options={me.branches.map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          aria-label="Device export file"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <Button type="button" variant="outline" onClick={() => input.current?.click()}>
          <FileUp aria-hidden />
          {file ? "Choose another file" : "Choose the file"}
        </Button>
        {file ? <span className="text-sm">{file.name}</span> : null}
      </div>
      {result ? (
        <div className="rounded-md border p-3 text-sm" role="status">
          <p className="font-medium">
            {result.days} day{result.days === 1 ? "" : "s"} read: {result.created} new,{" "}
            {result.updated} updated.
          </p>
          {result.skipped.length > 0 ? (
            <ul className="mt-2 list-disc pl-5 text-muted-foreground">
              {result.skipped.slice(0, 10).map((row) => (
                <li key={row.row}>
                  Row {row.row}: {row.reason}
                </li>
              ))}
              {result.skipped.length > 10 ? (
                <li>and {result.skipped.length - 10} more rows</li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}
      <FormError message={tooLarge ?? (upload.isError ? detailedError(upload.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {result ? "Close" : "Cancel"}
        </Button>
        <Button
          type="submit"
          disabled={!file || !branchId || upload.isPending}
          aria-busy={upload.isPending}
        >
          Import
        </Button>
      </DialogFooter>
    </form>
  );
}
