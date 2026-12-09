"use client";

import type { TaskDto, TaskPriority } from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { TASK_PRIORITY, TASK_STATUS } from "./model";

export const taskRoute = (id: string) => `/tasks/${id}`;
export const templateRoute = (id: string) => `/tasks/checklists/${id}`;
export const DUE_MINUTE_LENGTH = "YYYY-MM-DDTHH:MM".length;

export function TaskStatusBadge({ status }: { status: TaskDto["status"] }) {
  const shown = TASK_STATUS[status];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const shown = TASK_PRIORITY[priority];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

export function DueText({ task }: { task: TaskDto }) {
  if (!task.dueAt) return <span className="text-muted-foreground">No due time</span>;
  return (
    <span className="flex flex-col gap-0.5">
      <time dateTime={task.dueAt}>{formatDateTime(task.dueAt)}</time>
      {task.overdue ? <Badge tone="destructive">Overdue</Badge> : null}
      {task.late ? <Badge tone="warning">Done late</Badge> : null}
    </span>
  );
}

export const progressLabel = (task: TaskDto) =>
  task.progress.total === 0 ? "—" : `${String(task.progress.done)}/${String(task.progress.total)}`;

export const branchOptions = (
  branches: readonly { id: string; code: string; name: string }[] | undefined,
  any: string,
) => [
  { value: "", label: any },
  ...(branches ?? []).map((branch) => ({
    value: branch.id,
    label: `${branch.code} · ${branch.name}`,
  })),
];
