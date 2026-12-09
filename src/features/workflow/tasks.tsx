"use client";

import {
  DOC_REF_TYPE_LABELS,
  TASK_SOURCE_LABELS,
  TASK_SOURCES,
  TASK_STATUSES,
  type TaskDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ListChecks, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";
import { useAllBranches } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { workflowKeys } from "./api";
import { assigneeText, TASK_STATUS } from "./model";
import {
  branchOptions,
  DueText,
  PriorityBadge,
  progressLabel,
  taskRoute,
  TaskStatusBadge,
} from "./task-parts";

const taskColumns: ColumnDef<TaskDto>[] = [
  {
    id: "title",
    header: "Task",
    cell: ({ row }) => (
      <Link href={taskRoute(row.original.id)} className="flex min-w-44 flex-col hover:underline">
        <span className="font-medium">{row.original.title}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.ref
            ? DOC_REF_TYPE_LABELS[row.original.ref.type]
            : TASK_SOURCE_LABELS[row.original.source]}
        </span>
      </Link>
    ),
    meta: { label: "Task", csv: (row) => row.title },
  },
  {
    id: "assignee",
    header: "With",
    cell: ({ row }) => assigneeText(row.original),
    meta: { label: "With", csv: (row) => assigneeText(row) },
  },
  {
    id: "dueAt",
    header: "Due",
    cell: ({ row }) => <DueText task={row.original} />,
    meta: { label: "Due", sortField: "dueAt", csv: (row) => row.dueAt ?? "" },
  },
  {
    id: "progress",
    header: "Checklist",
    cell: ({ row }) => <span className="tabular-nums">{progressLabel(row.original)}</span>,
    meta: { label: "Checklist", lowPriority: true, csv: (row) => progressLabel(row) },
  },
  {
    id: "priority",
    header: "Priority",
    cell: ({ row }) => <PriorityBadge priority={row.original.priority} />,
    meta: {
      label: "Priority",
      sortField: "priority",
      lowPriority: true,
      csv: (row) => row.priority,
    },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.code },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <TaskStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => TASK_STATUS[row.status].label },
  },
];

/** WFL-05: tasks and checklists — mine first; managers see every task at their branches. */
export function TasksList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<TaskDto>({
    screen: "tasks",
    path: "/tasks",
    queryKey: (query) => workflowKeys.list("tasks", query),
    sort: "dueAt",
    filters: { mine: "true", status: "", overdue: "", source: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Tasks"
        description="Work to do at the branches: recurring checklists, shelf-label changes after a price change, expiry pulls, and tasks people set for each other."
        actions={
          can("task.manage")
            ? [{ label: "New task", icon: Plus, onSelect: () => router.push("/tasks/new") }]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={taskColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(taskRoute(row.id))}
        caption="Tasks"
        exportName="tasks"
        toolbar={
          <FilterBar
            search={{ value: state.q, onChange: (q) => update({ q }), placeholder: "Task title" }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "mine",
                label: "Whose",
                value: state.filters.mine ?? "",
                options: [
                  { value: "true", label: "Mine and my roles'" },
                  { value: "", label: "Everyone's" },
                ],
                onChange: (mine) => update({ mine }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...TASK_STATUSES.map((value) => ({ value, label: TASK_STATUS[value].label })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "overdue",
                label: "Overdue",
                value: state.filters.overdue ?? "",
                options: [
                  { value: "", label: "Overdue or not" },
                  { value: "true", label: "Overdue only" },
                ],
                onChange: (overdue) => update({ overdue }),
              },
              {
                key: "source",
                label: "Source",
                value: state.filters.source ?? "",
                options: [
                  { value: "", label: "Any source" },
                  ...TASK_SOURCES.map((value) => ({ value, label: TASK_SOURCE_LABELS[value] })),
                ],
                onChange: (source) => update({ source }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: branchOptions(branches.data, "Every branch"),
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.title}</span>
              <TaskStatusBadge status={row.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {assigneeText(row)} · {row.branch.code} · checklist {progressLabel(row)}
            </span>
            <span className="text-sm">
              <DueText task={row} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ListChecks}
            title={screen.filtered ? "No tasks match" : "No tasks"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Tasks appear here when someone sets one or a recurring checklist falls due."
            }
          />
        }
      />
    </>
  );
}
