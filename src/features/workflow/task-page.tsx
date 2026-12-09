"use client";

import {
  DOC_REF_TYPE_LABELS,
  TASK_SOURCE_LABELS,
  type TaskDto,
  type TaskPriority,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Pencil, Play, RotateCcw, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { describedBy, Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { Fact } from "@/features/compliance/registers-parts";
import { SelectControl } from "@/features/settings/form-controls";
import { errorMessage, fieldErrorsOf, isStale } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useWorkflowMutation, workflowKeys } from "./api";
import {
  assigneeText,
  dhakaInstant,
  dhakaLocal,
  docLink,
  emptyTaskForm,
  requiredOpen,
  TASK_PRIORITY,
  taskActions,
  taskProblems,
  type TaskForm,
} from "./model";
import { DUE_MINUTE_LENGTH, TaskStatusBadge } from "./task-parts";
import { AssigneeFields, priorityOptions } from "./task-form-parts";

/** Whether a finished task met its due time. */
function onTimeText(task: TaskDto): string {
  if (!task.completedAt) return "—";
  return task.late ? "No, done late" : "Yes";
}

function assigneeKind(task: TaskDto): TaskForm["assignee"] {
  if (task.assignedTo) return "user";
  return task.assignedRole ? "role" : "none";
}

type TaskAction = ReturnType<typeof taskActions>[number];

const ACTION_DONE: Readonly<Record<TaskAction, string>> = {
  start: "Task started",
  complete: "Task done",
  reopen: "Task reopened",
  cancel: "Task cancelled",
};

/** WFL-05: one task — tick its checklist, start, finish; managers edit, reopen or cancel it. */
export function TaskPage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = useWorkflowMutation<TaskDto>();
  const [confirming, setConfirming] = useState<"cancel" | "reopen" | null>(null);
  const [editing, setEditing] = useState(false);
  const item = useQuery({
    queryKey: workflowKeys.item("task", id),
    queryFn: () => api.get<TaskDto>(`/tasks/${id}`),
  });
  const crumbs = [{ label: "Tasks", href: "/tasks" }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Task" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const manager = can("task.manage");
  const actions = taskActions(data, manager);
  const open = data.status === "open" || data.status === "in_progress";
  const left = requiredOpen(data);
  const act = (action: TaskAction, note: string | null = null) =>
    mutation.mutate(
      { path: `/tasks/${data.id}/actions`, body: { action, note } },
      {
        onSuccess: () => {
          toast.success(ACTION_DONE[action]);
          setConfirming(null);
        },
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const tick = (itemId: string, done: boolean) =>
    mutation.mutate(
      { path: `/tasks/${data.id}/items/${itemId}`, body: { done, note: null } },
      { onError: (failure) => toast.error(errorMessage(failure)) },
    );
  const startButton = (
    <Button onClick={() => act("start")} disabled={mutation.isPending}>
      <Play aria-hidden />
      Start
    </Button>
  );
  const doneButton = (
    <Button onClick={() => act("complete")} disabled={mutation.isPending || left > 0}>
      <CheckCircle2 aria-hidden />
      Mark done
    </Button>
  );
  const primary = [
    { when: actions.includes("start"), button: startButton },
    { when: actions.includes("complete"), button: doneButton },
  ].find((option) => option.when)?.button;
  return (
    <>
      <DocumentPage
        title={data.title}
        breadcrumbs={[...crumbs, { label: data.title }]}
        status={<TaskStatusBadge status={data.status} />}
        facts={[
          { label: "With", value: assigneeText(data) },
          { label: "Due", value: data.dueAt ? formatDateTime(data.dueAt) : "No due time" },
          { label: "Branch", value: data.branch.code },
          { label: "Priority", value: TASK_PRIORITY[data.priority].label },
        ]}
        primaryAction={primary}
        actions={[
          ...(actions.includes("start") && actions.includes("complete")
            ? [{ label: "Mark done", icon: CheckCircle2, onSelect: () => act("complete") }]
            : []),
          ...(manager && open
            ? [{ label: "Edit task", icon: Pencil, onSelect: () => setEditing(true) }]
            : []),
          ...(actions.includes("reopen")
            ? [{ label: "Reopen", icon: RotateCcw, onSelect: () => setConfirming("reopen") }]
            : []),
          ...(actions.includes("cancel")
            ? [
                {
                  label: "Cancel task",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setConfirming("cancel"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "checklist",
            label: "Checklist",
            content: (
              <div className="flex flex-col gap-4">
                {data.overdue ? (
                  <Alert tone="warning" title="Overdue">
                    It was due {formatDateTime(data.dueAt ?? data.createdAt)}.
                  </Alert>
                ) : null}
                {open && left > 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {left} required {left === 1 ? "item is" : "items are"} still to tick before it
                    can be marked done.
                  </p>
                ) : null}
                {data.checklist.length === 0 ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="No checklist"
                    description="Mark the task done when the work is finished."
                  />
                ) : (
                  <ul className="flex flex-col gap-2" aria-label="Checklist">
                    {data.checklist.map((entry) => (
                      <li key={entry.id} className="flex items-start gap-3 rounded-md border p-3">
                        <Checkbox
                          id={`item-${entry.id}`}
                          checked={entry.done}
                          disabled={!open || mutation.isPending}
                          onCheckedChange={(value) => tick(entry.id, value === true)}
                          className="mt-0.5"
                        />
                        <label
                          htmlFor={`item-${entry.id}`}
                          className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm"
                        >
                          <span
                            className={
                              entry.done ? "text-muted-foreground line-through" : undefined
                            }
                          >
                            {entry.label}
                            {entry.required ? null : (
                              <span className="ml-1 text-xs text-muted-foreground">(optional)</span>
                            )}
                          </span>
                          {entry.done && entry.doneBy ? (
                            <span className="text-xs text-muted-foreground">
                              {entry.doneBy.name},{" "}
                              {entry.doneAt ? formatDateTime(entry.doneAt) : ""}
                            </span>
                          ) : null}
                          {entry.note ? <span className="text-xs">“{entry.note}”</span> : null}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ),
          },
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                {data.description ? (
                  <p className="text-sm whitespace-pre-wrap">{data.description}</p>
                ) : null}
                <dl className="grid max-w-2xl gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
                  <Fact label="Source">
                    {TASK_SOURCE_LABELS[data.source]}
                    {data.template ? ` · ${data.template.name}` : ""}
                  </Fact>
                  <Fact label="About">
                    {data.ref ? (
                      <Link
                        href={docLink(data.ref.type, data.ref.id)}
                        className="underline underline-offset-2"
                      >
                        {DOC_REF_TYPE_LABELS[data.ref.type]}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </Fact>
                  <Fact label="Created">
                    {data.createdBy?.name ?? "System"}, {formatDateTime(data.createdAt)}
                  </Fact>
                  <Fact label="Started">
                    {data.startedAt ? formatDateTime(data.startedAt) : "—"}
                  </Fact>
                  <Fact label="Done">
                    {data.completedAt
                      ? `${data.completedBy?.name ?? "—"}, ${formatDateTime(data.completedAt)}`
                      : "—"}
                  </Fact>
                  <Fact label="On time">{onTimeText(data)}</Fact>
                </dl>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "task", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title={confirming === "cancel" ? "Cancel this task?" : "Reopen this task?"}
        description={
          confirming === "cancel"
            ? "It stays in the list as cancelled and no longer counts as open or overdue."
            : "It goes back to open so the work can be done again."
        }
        confirmLabel={confirming === "cancel" ? "Cancel task" : "Reopen"}
        destructive={confirming === "cancel"}
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) => (confirming ? act(confirming, reason) : undefined)}
      />
      {editing ? <EditTaskDialog task={data} onClose={() => setEditing(false)} /> : null}
    </>
  );
}

function EditTaskDialog({ task, onClose }: { task: TaskDto; onClose: () => void }) {
  const mutation = useWorkflowMutation<TaskDto>();
  const [form, setForm] = useState<TaskForm>(() => ({
    ...emptyTaskForm(),
    title: task.title,
    description: task.description ?? "",
    priority: task.priority,
    dueAt: dhakaLocal(task.dueAt).slice(0, DUE_MINUTE_LENGTH),
    assignee: assigneeKind(task),
    user: task.assignedTo,
    roleId: task.assignedRole?.id ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<TaskForm>) => setForm((current) => ({ ...current, ...patch }));
  const save = () => {
    const problems = taskProblems(form);
    if (Object.keys(problems).length > 0) return setErrors(problems);
    const description = form.description.trim();
    mutation.mutate(
      {
        method: "patch",
        path: `/tasks/${task.id}`,
        body: {
          title: form.title.trim(),
          description: description === "" ? null : description,
          priority: form.priority,
          dueAt: dhakaInstant(form.dueAt),
          assignedToUserId: form.assignee === "user" ? (form.user?.id ?? null) : null,
          assignedToRoleId: form.assignee === "role" ? form.roleId : null,
          ifUnmodifiedSince: task.updatedAt,
        },
      },
      {
        onSuccess: () => {
          toast.success("Task saved");
          onClose();
        },
        onError: (failure) => {
          if (isStale(failure))
            return setErrors({
              form: "Someone changed this task meanwhile. Close and open it again.",
            });
          const fields = fieldErrorsOf(failure);
          setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
        },
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>Edit task</DialogTitle>
            <DialogDescription>The checklist stays as it is; ticks are kept.</DialogDescription>
          </DialogHeader>
          <Field
            id="edit-title"
            label="What needs doing"
            required
            error={errors.title || undefined}
          >
            <Input
              {...describedBy("edit-title", errors.title)}
              value={form.title}
              maxLength={160}
              onChange={(event) => set({ title: event.target.value })}
            />
          </Field>
          <Field id="edit-description" label="Details">
            <Textarea
              id="edit-description"
              value={form.description}
              maxLength={2000}
              onChange={(event) => set({ description: event.target.value })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="edit-priority" label="Priority">
              <SelectControl
                id="edit-priority"
                value={form.priority}
                onChange={(value) => set({ priority: value as TaskPriority })}
                options={priorityOptions}
                placeholder="Priority"
              />
            </Field>
            <Field id="edit-due" label="Due" hint="Dhaka time." error={errors.dueAt || undefined}>
              <Input
                {...describedBy("edit-due", errors.dueAt)}
                type="datetime-local"
                value={form.dueAt}
                onChange={(event) => set({ dueAt: event.target.value })}
              />
            </Field>
          </div>
          <AssigneeFields form={form} set={set} errors={errors} />
          <FormError message={errors.form || null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Save task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
