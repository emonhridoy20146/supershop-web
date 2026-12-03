"use client";

import {
  addBusinessDays,
  businessDateOf,
  clockTimeSchema,
  shiftTouchesNight,
  type EmployeeListItemDto,
  type HolidayDto,
  type RosterEntryDto,
} from "@supershop/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Copy, Save, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { detailedError } from "@/features/finance/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { hrKeys, useHrMutation } from "./api";
import {
  cellKey,
  cellOf,
  hoursText,
  PROBLEM_LABELS,
  rosterChanges,
  savedCells,
  weekCheck,
  weekDays,
  weekStartOf,
  type RosterCell,
} from "./roster-model";

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const dayOfMonth = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dayName = (day: string) => weekday.format(new Date(`${day}T00:00:00Z`));
const dayLabel = (day: string) => dayOfMonth.format(new Date(`${day}T00:00:00Z`));

const PRESETS = [
  { label: "Morning", start: "08:00", end: "16:00" },
  { label: "Day", start: "10:00", end: "18:00" },
  { label: "Evening", start: "14:00", end: "22:00" },
] as const;

function cellText(cell: RosterCell): string {
  if (cell.kind === "shift") return `${cell.start}–${cell.end}`;
  if (cell.kind === "day_off") return "Off";
  return "—";
}

function useHolidays(branchId: string, years: readonly number[]) {
  return useQuery({
    queryKey: hrKeys.list("holidays", { branchId, years }),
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
    enabled: branchId !== "",
    staleTime: 300_000,
  });
}

/** A refused roster as words; night shifts without consent name the people and days (HRM-14). */
function rosterError(failure: unknown, rows: readonly EmployeeListItemDto[]): string {
  if (failure instanceof ApiError && failure.rule === "NIGHT_WORK_CONSENT") {
    const details = failure.details as { shifts?: { employeeId: string; workDate: string }[] };
    const shifts = (details.shifts ?? [])
      .map(
        (shift) =>
          `${rows.find((row) => row.id === shift.employeeId)?.name ?? "An employee"} on ${formatDate(shift.workDate)}`,
      )
      .join(", ");
    return `A woman can work between 10 pm and 6 am only with her written consent on record. Record it on her Consents tab, or change these shifts: ${shifts}.`;
  }
  return detailedError(failure);
}

/** HRM-03/13: who works when, a week (Saturday–Friday) at a time, within the legal limits. */
export function RosterPlanner() {
  const { me, activeBranch, can } = useSession();
  const manage = can("roster.manage");
  const queryClient = useQueryClient();
  const mutation = useHrMutation<RosterEntryDto[]>();
  const today = businessDateOf(new Date());
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [weekStart, setWeekStart] = useState(weekStartOf(today));
  const [draft, setDraft] = useState<Map<string, RosterCell>>(new Map());
  const [editing, setEditing] = useState<{ employee: EmployeeListItemDto; day: string } | null>(
    null,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const days = weekDays(weekStart);
  const weekEnd = days[6] ?? weekStart;
  const employees = useQuery({
    queryKey: hrKeys.list("employees", { branchId, status: "active", roster: true }),
    queryFn: async () =>
      (
        await api.list<EmployeeListItemDto>("/employees", {
          query: { branchId, status: "active", pageSize: 100, sort: "name" },
        })
      ).data,
    enabled: branchId !== "",
  });
  const roster = useQuery({
    queryKey: hrKeys.list("rosters", { branchId, weekStart }),
    queryFn: () =>
      api.get<RosterEntryDto[]>("/rosters", { query: { branchId, from: weekStart, to: weekEnd } }),
    enabled: branchId !== "",
  });
  const holidays = useHolidays(branchId, [
    ...new Set([Number(weekStart.slice(0, 4)), Number(weekEnd.slice(0, 4))]),
  ]);
  const holidayOn = new Map((holidays.data ?? []).map((holiday) => [holiday.date, holiday.name]));
  const saved = savedCells(roster.data ?? []);
  const changes = rosterChanges(saved, draft);
  const dirty = changes.length > 0;

  const goTo = (start: string) => {
    if (dirty && !window.confirm("Leave this week without saving the changes?")) return;
    setDraft(new Map());
    setProblem(null);
    setWeekStart(start);
  };
  const move = (weeks: number) => goTo(addBusinessDays(weekStart, weeks * 7));
  const setCells = (employeeId: string, workDates: readonly string[], cell: RosterCell) =>
    setDraft((current) => {
      const next = new Map(current);
      for (const workDate of workDates) next.set(cellKey(employeeId, workDate), cell);
      return next;
    });
  const copyLastWeek = async () => {
    const previousStart = addBusinessDays(weekStart, -7);
    try {
      const previous = await queryClient.fetchQuery({
        queryKey: hrKeys.list("rosters", { branchId, weekStart: previousStart }),
        queryFn: () =>
          api.get<RosterEntryDto[]>("/rosters", {
            query: { branchId, from: previousStart, to: addBusinessDays(previousStart, 6) },
          }),
      });
      if (previous.length === 0) return toast.info("Nothing was planned last week");
      const cells = savedCells(previous);
      setDraft((current) => {
        const next = new Map(current);
        for (const [key, cell] of cells) {
          const [employeeId = "", workDate = ""] = key.split("|");
          next.set(cellKey(employeeId, addBusinessDays(workDate, 7)), cell);
        }
        return next;
      });
      toast.success("Last week copied: check it and save");
    } catch (error) {
      toast.error(detailedError(error));
    }
  };
  const rows = employees.data ?? [];
  const checks = new Map(
    rows.map((employee) => [
      employee.id,
      weekCheck((day) => cellOf(saved, draft, employee.id, day), weekStart),
    ]),
  );
  const breaking = rows.filter((employee) => (checks.get(employee.id)?.problems.length ?? 0) > 0);
  const save = () => {
    if (breaking.length > 0)
      return setProblem(
        `Fix the week first: ${breaking
          .map(
            (employee) =>
              `${employee.name} has ${checks
                .get(employee.id)
                ?.problems.map((code) => PROBLEM_LABELS[code])
                .join(" and ")}`,
          )
          .join("; ")}.`,
      );
    setProblem(null);
    mutation.mutate(
      { method: "put", path: "/rosters", body: { branchId, entries: changes } },
      {
        onSuccess: () => {
          toast.success(`Roster for ${formatDate(weekStart)} to ${formatDate(weekEnd)} saved`);
          setDraft(new Map());
        },
        onError: (failure) => setProblem(rosterError(failure, rows)),
      },
    );
  };

  return (
    <>
      <PageHeader
        title="Rosters"
        description="Plan each person's shifts and days off for the week. The law allows at most 10 hours a day and 60 a week, with at least one day off."
      />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full sm:w-72">
          <Field id="roster-branch" label="Branch">
            <SelectControl
              id="roster-branch"
              value={branchId}
              onChange={(value) => {
                if (dirty && !window.confirm("Leave this branch without saving the changes?"))
                  return;
                setDraft(new Map());
                setBranchId(value);
              }}
              placeholder="Choose the branch"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => move(-1)} aria-label="Week before">
            <ChevronLeft aria-hidden />
          </Button>
          <span className="min-w-44 text-center text-sm font-medium" aria-live="polite">
            {formatDate(weekStart)} – {formatDate(weekEnd)}
          </span>
          <Button variant="outline" size="icon" onClick={() => move(1)} aria-label="Week after">
            <ChevronRight aria-hidden />
          </Button>
          {weekStart !== weekStartOf(today) ? (
            <Button variant="ghost" size="sm" onClick={() => goTo(weekStartOf(today))}>
              This week
            </Button>
          ) : null}
          {manage ? (
            <Button variant="outline" size="sm" onClick={() => void copyLastWeek()}>
              <Copy aria-hidden />
              Copy last week
            </Button>
          ) : null}
        </div>
      </div>
      {employees.isPending || roster.isPending ? (
        <PageSkeleton rows={6} />
      ) : employees.isError ? (
        <ErrorState error={employees.error} onRetry={() => void employees.refetch()} />
      ) : roster.isError ? (
        <ErrorState error={roster.error} onRetry={() => void roster.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Nobody to plan"
          description="Employees working at this branch appear here."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {breaking.length > 0 ? (
            <Alert tone="warning" title="Over the legal limits">
              {breaking.map((employee) => employee.name).join(", ")}:{" "}
              {[...new Set(breaking.flatMap((employee) => checks.get(employee.id)?.problems ?? []))]
                .map((code) => PROBLEM_LABELS[code])
                .join(", ")}
              .
            </Alert>
          ) : null}
          <div className="rounded-lg border">
            <Table className="min-w-[56rem]">
              <caption className="sr-only">
                Roster for {formatDate(weekStart)} to {formatDate(weekEnd)}
              </caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="sticky left-0 z-10 bg-background">Employee</TableHead>
                  {days.map((day) => (
                    <TableHead
                      key={day}
                      className={cn("text-center", day === today && "text-primary")}
                    >
                      <span className="block">{dayName(day)}</span>
                      <span className="block text-xs font-normal">{dayLabel(day)}</span>
                      {holidayOn.has(day) ? (
                        <Badge tone="info" className="mt-1">
                          {holidayOn.get(day)}
                        </Badge>
                      ) : null}
                    </TableHead>
                  ))}
                  <TableHead className="text-right">Week</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((employee) => {
                  const check = checks.get(employee.id);
                  return (
                    <TableRow key={employee.id}>
                      <TableCell className="sticky left-0 z-10 min-w-40 bg-background">
                        <span className="block font-medium">{employee.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {employee.designation?.name ?? employee.code}
                        </span>
                      </TableCell>
                      {days.map((day) => {
                        const cell = cellOf(saved, draft, employee.id, day);
                        const changed =
                          draft.has(cellKey(employee.id, day)) &&
                          JSON.stringify(cell) !==
                            JSON.stringify(
                              saved.get(cellKey(employee.id, day)) ?? { kind: "none" },
                            );
                        return (
                          <TableCell key={day} className="p-1 text-center">
                            <button
                              type="button"
                              disabled={!manage}
                              onClick={() => setEditing({ employee, day })}
                              aria-label={`${employee.name}, ${dayName(day)} ${dayLabel(day)}: ${cell.kind === "shift" ? `${cell.start} to ${cell.end}` : cell.kind === "day_off" ? "day off" : "not planned"}${changed ? ", not saved" : ""}`}
                              className={cn(
                                "min-h-11 w-full rounded-md border px-1 text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default sm:min-h-9",
                                cell.kind === "shift" && "border-primary/40 bg-primary/10",
                                cell.kind === "day_off" && "bg-muted text-muted-foreground",
                                cell.kind === "none" && "border-dashed text-muted-foreground",
                                changed && "ring-2 ring-warning",
                                manage && "hover:bg-accent",
                              )}
                            >
                              {cellText(cell)}
                            </button>
                          </TableCell>
                        );
                      })}
                      <TableCell className="text-right whitespace-nowrap">
                        <span
                          className={cn(
                            "font-medium tabular-nums",
                            (check?.problems.length ?? 0) > 0 && "text-destructive-strong",
                          )}
                        >
                          {hoursText(check?.minutes ?? 0)}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <FormError message={problem} />
          {manage ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {dirty ? (
                <span className="mr-auto text-sm text-muted-foreground" aria-live="polite">
                  {changes.length} unsaved change{changes.length === 1 ? "" : "s"}
                </span>
              ) : null}
              <Button
                variant="outline"
                onClick={() => {
                  setDraft(new Map());
                  setProblem(null);
                }}
                disabled={!dirty}
              >
                <Undo2 aria-hidden />
                Discard
              </Button>
              <Button
                onClick={save}
                disabled={!dirty || mutation.isPending}
                aria-busy={mutation.isPending}
              >
                <Save aria-hidden />
                Save roster
              </Button>
            </div>
          ) : null}
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <CellForm
              key={`${editing.employee.id}-${editing.day}`}
              name={editing.employee.name}
              day={editing.day}
              days={days}
              cell={cellOf(saved, draft, editing.employee.id, editing.day)}
              onApply={(workDates, cell) => {
                setCells(editing.employee.id, workDates, cell);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CellForm({
  name,
  day,
  days,
  cell,
  onApply,
  onCancel,
}: {
  name: string;
  day: string;
  days: readonly string[];
  cell: RosterCell;
  onApply: (workDates: string[], cell: RosterCell) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<RosterCell["kind"]>(cell.kind === "none" ? "shift" : cell.kind);
  const [start, setStart] = useState(cell.kind === "shift" ? cell.start : "09:00");
  const [end, setEnd] = useState(cell.kind === "shift" ? cell.end : "17:00");
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set([day]));
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (kind === "shift") {
          if (!clockTimeSchema.safeParse(start).success || !clockTimeSchema.safeParse(end).success)
            return setProblem("Use times like 09:30");
          if (start === end) return setProblem("The shift starts and ends at the same time");
        }
        if (picked.size === 0) return setProblem("Tick at least one day");
        onApply(
          [...picked],
          kind === "shift"
            ? { kind, start, end }
            : kind === "day_off"
              ? { kind }
              : { kind: "none" },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{name}</DialogTitle>
        <DialogDescription>
          {dayName(day)} {formatDate(day)}. Saved with the rest of the week.
        </DialogDescription>
      </DialogHeader>
      <Field id="cell-kind" label="Plan">
        <SelectControl
          id="cell-kind"
          value={kind}
          onChange={(value) => setKind(value as RosterCell["kind"])}
          placeholder="Plan"
          options={[
            { value: "shift", label: "A shift" },
            { value: "day_off", label: "Day off" },
            { value: "none", label: "Not planned" },
          ]}
        />
      </Field>
      {kind === "shift" ? (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Common shifts">
            {PRESETS.map((preset) => (
              <Button
                key={preset.label}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setStart(preset.start);
                  setEnd(preset.end);
                }}
              >
                {preset.label} {preset.start}–{preset.end}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="cell-start" label="Starts">
              <Input
                id="cell-start"
                type="time"
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </Field>
            <Field
              id="cell-end"
              label="Ends"
              hint={end && start && end <= start ? "Ends the next morning" : undefined}
            >
              <Input
                id="cell-end"
                type="time"
                value={end}
                onChange={(event) => setEnd(event.target.value)}
              />
            </Field>
          </div>
          {start && end && shiftTouchesNight(start, end) ? (
            <p className="rounded-md border border-warning/50 bg-warning-soft p-3 text-sm">
              This shift runs between 10 pm and 6 am. A woman may work it only with her written
              consent on record (Consents tab of her employee page).
            </p>
          ) : null}
        </>
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Days</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {days.map((workDate) => (
            <label key={workDate} className="flex min-h-11 items-center gap-2 text-sm sm:min-h-9">
              <Checkbox
                checked={picked.has(workDate)}
                onCheckedChange={(checked) =>
                  setPicked((current) => {
                    const next = new Set(current);
                    if (checked === true) next.add(workDate);
                    else next.delete(workDate);
                    return next;
                  })
                }
              />
              {dayName(workDate)} {dayLabel(workDate)}
            </label>
          ))}
        </div>
      </fieldset>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Apply</Button>
      </DialogFooter>
    </form>
  );
}
