"use client";

import { type TaskTemplateDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Repeat } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { workflowKeys } from "./api";
import { scheduleText } from "./model";
import { templateRoute } from "./task-parts";

function branchesText(template: TaskTemplateDto): string {
  return template.branches.length === 0
    ? "Every branch"
    : template.branches.map((branch) => branch.code).join(", ");
}

const templateColumns: ColumnDef<TaskTemplateDto>[] = [
  {
    id: "name",
    header: "Checklist",
    cell: ({ row }) => (
      <Link
        href={templateRoute(row.original.id)}
        className="flex min-w-40 flex-col hover:underline"
      >
        <span className="font-medium">{row.original.name}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.checklist.length} item{row.original.checklist.length === 1 ? "" : "s"} ·{" "}
          {row.original.title}
        </span>
      </Link>
    ),
    meta: { label: "Checklist", sortField: "name", csv: (row) => row.name },
  },
  {
    id: "schedule",
    header: "When",
    cell: ({ row }) => scheduleText(row.original),
    meta: { label: "When", csv: (row) => scheduleText(row) },
  },
  {
    id: "branches",
    header: "Branches",
    cell: ({ row }) => branchesText(row.original),
    meta: { label: "Branches", lowPriority: true, csv: (row) => branchesText(row) },
  },
  {
    id: "role",
    header: "Given to",
    cell: ({ row }) => row.original.assignedRole?.name ?? "Nobody (branch)",
    meta: { label: "Given to", lowPriority: true, csv: (row) => row.assignedRole?.name ?? "" },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) =>
      row.original.isActive ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>,
    meta: { label: "Status", csv: (row) => (row.isActive ? "Active" : "Inactive") },
  },
];

/** WFL-05: checklists that become tasks by themselves — opening, closing, weekly cleaning. */
export function TaskTemplatesList() {
  const router = useRouter();
  const screen = useListScreen<TaskTemplateDto>({
    screen: "tasks.checklists",
    path: "/task-templates",
    queryKey: (query) => workflowKeys.list("templates", query),
    sort: "name",
    filters: { active: "active" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Recurring checklists"
        description="Each becomes a task at every branch it covers on its days, shortly after midnight, due at its time."
        actions={[
          {
            label: "New checklist",
            icon: Plus,
            onSelect: () => router.push("/tasks/checklists/new"),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={templateColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(templateRoute(row.id))}
        caption="Recurring checklists"
        exportName="recurring-checklists"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Checklist name",
            }}
            filters={[
              {
                key: "active",
                label: "Status",
                value: state.filters.active ?? "active",
                options: STATUS_FILTER_OPTIONS,
                onChange: (active) => update({ active }),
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
              <span className="font-medium">{row.name}</span>
              {row.isActive ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>}
            </div>
            <span className="text-sm">{scheduleText(row)}</span>
            <span className="text-sm text-muted-foreground">
              {branchesText(row)} · {row.checklist.length} items
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Repeat}
            title={screen.filtered ? "No checklists match" : "No recurring checklists"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Set up the opening and closing checklists so each branch gets them every day."
            }
          />
        }
      />
    </>
  );
}
