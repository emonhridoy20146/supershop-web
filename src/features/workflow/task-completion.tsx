"use client";

import { businessDateOf, type TaskCompletionRowDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAllBranches } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate, formatPercent } from "@/lib/format";
import { workflowKeys } from "./api";
import { branchOptions } from "./task-parts";

const MONTH_START_LENGTH = "YYYY-MM".length;

/** WFL-05: how many tasks each branch finished, and on time, over a period (by due date). */
export function TaskCompletion() {
  const branches = useAllBranches("active");
  const [today] = useState(() => businessDateOf(new Date()));
  const [range, setRange] = useState({
    from: `${today.slice(0, MONTH_START_LENGTH)}-01`,
    to: today,
    branchId: "",
  });
  const report = useQuery({
    queryKey: workflowKeys.list("completion", range),
    queryFn: () =>
      api.get<TaskCompletionRowDto[]>("/tasks/completion", {
        query: {
          from: range.from,
          to: range.to,
          ...(range.branchId ? { branchId: range.branchId } : {}),
        },
      }),
    enabled: range.from !== "" && range.to !== "" && range.from <= range.to,
  });
  return (
    <>
      <PageHeader
        title="Task completion"
        description="Tasks due in the period, by branch: done on time, done late, still open and overdue."
      />
      <div className="mb-4">
        <FilterBar
          dateRange={{
            from: range.from,
            to: range.to,
            onChange: ({ from, to }) => setRange((current) => ({ ...current, from, to })),
          }}
          filters={[
            {
              key: "branchId",
              label: "Branch",
              value: range.branchId,
              options: branchOptions(branches.data, "Every branch"),
              onChange: (branchId) => setRange((current) => ({ ...current, branchId })),
            },
          ]}
          activeCount={range.branchId ? 1 : 0}
          onClear={() => setRange((current) => ({ ...current, branchId: "" }))}
        />
      </div>
      {report.isPending && report.fetchStatus !== "idle" ? <PageSkeleton rows={3} /> : null}
      {report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : null}
      {report.data?.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No tasks due in this period"
          description="Pick a longer period or another branch."
        />
      ) : null}
      {report.data && report.data.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">
              Task completion from {formatDate(range.from)} to {formatDate(range.to)}
            </caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Branch</TableHead>
                <TableHead className="text-right">Due</TableHead>
                <TableHead className="text-right">Done</TableHead>
                <TableHead className="text-right">On time</TableHead>
                <TableHead className="text-right">Late</TableHead>
                <TableHead className="text-right">Open</TableHead>
                <TableHead className="text-right">Overdue</TableHead>
                <TableHead className="text-right">Cancelled</TableHead>
                <TableHead className="text-right">Completion</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.data.map((row) => (
                <TableRow key={row.branch.id}>
                  <TableCell>
                    <Link
                      href={`/tasks?mine=&branchId=${row.branch.id}&from=${range.from}&to=${range.to}`}
                      className="hover:underline"
                    >
                      <span className="font-medium">{row.branch.code}</span>{" "}
                      <span className="text-muted-foreground">{row.branch.name}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.total}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.done}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.onTime}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.late}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.open}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.overdue > 0 ? (
                      <Badge tone="destructive">{row.overdue}</Badge>
                    ) : (
                      row.overdue
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.cancelled}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatPercent(row.completionBp)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </>
  );
}
