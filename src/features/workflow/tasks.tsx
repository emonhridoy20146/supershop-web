"use client";

import {
  businessDateOf,
  DOC_REF_TYPE_LABELS,
  TASK_PRIORITIES,
  TASK_RECURRENCES,
  TASK_SOURCE_LABELS,
  TASK_SOURCES,
  TASK_STATUSES,
  uuidv7,
  type DocRefType,
  type TaskCompletionRowDto,
  type TaskDto,
  type TaskPriority,
  type TaskRecurrence,
  type TaskTemplateDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { Fact } from "@/features/compliance/registers";
import { CheckboxList, SelectControl, SwitchRow } from "@/features/settings/form-controls";
import {
  errorMessage,
  isStale,
  STATUS_FILTER_OPTIONS,
  useAllBranches,
  useEveryRole,
} from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { useWorkflowMutation, workflowKeys } from "./api";
import {
  assigneeText,
  dhakaInstant,
  dhakaLocal,
  docLink,
  emptyTaskForm,
  emptyTemplateForm,
  newChecklistItem,
  RECURRENCE_LABELS,
  requiredOpen,
  scheduleText,
  TASK_PRIORITY,
  TASK_STATUS,
  taskActions,
  taskBody,
  taskProblems,
  templateBody,
  templateFormOf,
  templateProblems,
  WEEKDAYS,
  type ChecklistDraft,
  type TaskForm,
  type TemplateForm,
} from "./model";
import { canFindPeople, PersonPicker } from "./people";
import { fieldErrorsOf } from "./rules";

const taskRoute = (id: string) => `/tasks/${id}`;
const templateRoute = (id: string) => `/tasks/checklists/${id}`;
const DUE_MINUTE_LENGTH = "YYYY-MM-DDTHH:MM".length;

/** WFL-05: the tasks section — tasks, recurring checklists and completion by branch. */
export function TasksNav() {
  const { can } = useSession();
  const tabs: (SectionTab & { show: boolean })[] = [
    {
      href: "/tasks",
      label: "Tasks",
      icon: ListChecks,
      show: true,
      match: (pathname) =>
        pathname === "/tasks" ||
        (pathname.startsWith("/tasks/") &&
          !pathname.startsWith("/tasks/checklists") &&
          !pathname.startsWith("/tasks/completion")),
    },
    {
      href: "/tasks/checklists",
      label: "Recurring checklists",
      icon: Repeat,
      show: can("task.manage"),
    },
    { href: "/tasks/completion", label: "Completion", icon: BarChart3, show: can("task.manage") },
  ];
  return <SectionTabs label="Tasks" tabs={tabs.filter((tab) => tab.show)} />;
}

export function TaskStatusBadge({ status }: { status: TaskDto["status"] }) {
  const shown = TASK_STATUS[status];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const shown = TASK_PRIORITY[priority];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

function DueText({ task }: { task: TaskDto }) {
  if (!task.dueAt) return <span className="text-muted-foreground">No due time</span>;
  return (
    <span className="flex flex-col gap-0.5">
      <time dateTime={task.dueAt}>{formatDateTime(task.dueAt)}</time>
      {task.overdue ? <Badge tone="destructive">Overdue</Badge> : null}
      {task.late ? <Badge tone="warning">Done late</Badge> : null}
    </span>
  );
}

const progressLabel = (task: TaskDto) =>
  task.progress.total === 0 ? "—" : `${String(task.progress.done)}/${String(task.progress.total)}`;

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

const branchOptions = (
  branches: readonly { id: string; code: string; name: string }[] | undefined,
  any: string,
) => [
  { value: "", label: any },
  ...(branches ?? []).map((branch) => ({
    value: branch.id,
    label: `${branch.code} · ${branch.name}`,
  })),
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

/** Rows of a checklist being typed: label, required, remove; Enter in the last row adds one. */
function ChecklistEditor({
  id,
  items,
  onChange,
  error,
}: {
  id: string;
  items: readonly ChecklistDraft[];
  onChange: (items: ChecklistDraft[]) => void;
  error?: string | undefined;
}) {
  const set = (key: string, patch: Partial<ChecklistDraft>) =>
    onChange(items.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  return (
    <fieldset
      className="flex flex-col gap-2 md:col-span-2"
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <legend className="mb-1 text-sm font-medium">Checklist</legend>
      <ol className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li key={item.key} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <span className="w-6 text-right text-sm text-muted-foreground tabular-nums">
              {index + 1}.
            </span>
            <Input
              id={`${id}-${String(index)}`}
              aria-label={`Checklist item ${String(index + 1)}`}
              value={item.label}
              maxLength={200}
              className="min-w-0 flex-1"
              onChange={(event) => set(item.key, { label: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter" && index === items.length - 1) {
                  event.preventDefault();
                  onChange([...items, newChecklistItem()]);
                }
              }}
            />
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <Checkbox
                checked={item.required}
                onCheckedChange={(value) => set(item.key, { required: value === true })}
                aria-label={`Item ${String(index + 1)} must be done`}
              />
              Required
            </label>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove item ${String(index + 1)}`}
              disabled={items.length === 1}
              onClick={() => onChange(items.filter((entry) => entry.key !== item.key))}
            >
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => onChange([...items, newChecklistItem()])}
      >
        <Plus aria-hidden />
        Add item
      </Button>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Who the task goes to: one person, anyone with a role at the branch, or nobody yet. */
function AssigneeFields({
  form,
  set,
  errors,
}: {
  form: Pick<TaskForm, "assignee" | "user" | "roleId">;
  set: (patch: Partial<TaskForm>) => void;
  errors: Record<string, string>;
}) {
  const { can } = useSession();
  const roles = useEveryRole("active");
  return (
    <>
      <Field id="task-assignee" label="Give it to">
        <SelectControl
          id="task-assignee"
          value={form.assignee}
          onChange={(value) =>
            set({ assignee: value === "user" || value === "role" ? value : "none" })
          }
          options={[
            { value: "role", label: "Anyone with a role" },
            ...(canFindPeople(can) ? [{ value: "user", label: "One person" }] : []),
            { value: "none", label: "Nobody yet" },
          ]}
          placeholder="Choose"
        />
      </Field>
      {form.assignee === "role" ? (
        <Field
          id="task-role"
          label="Role"
          required
          hint="The first of them to start it takes it."
          error={errors.assignedToRoleId || undefined}
        >
          <SelectControl
            id="task-role"
            value={form.roleId}
            onChange={(roleId) => set({ roleId })}
            options={(roles.data ?? []).map((role) => ({ value: role.id, label: role.name }))}
            placeholder="Choose the role"
            invalid={Boolean(errors.assignedToRoleId)}
          />
        </Field>
      ) : null}
      {form.assignee === "user" ? (
        <Field id="task-user" label="Person" required error={errors.assignedToUserId || undefined}>
          <PersonPicker
            id="task-user"
            value={form.user}
            onChange={(user) => set({ user })}
            invalid={Boolean(errors.assignedToUserId)}
          />
        </Field>
      ) : null}
    </>
  );
}

const priorityOptions = TASK_PRIORITIES.map((value) => ({
  value,
  label: TASK_PRIORITY[value].label,
}));

/** WFL-05: set a task at the acting branch, optionally about a document. */
export function TaskNew({ refType, refId }: { refType: DocRefType | null; refId: string | null }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const mutation = useWorkflowMutation<TaskDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<TaskForm>(emptyTaskForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<TaskForm>) => setForm((current) => ({ ...current, ...patch }));
  const ref = refType && refId ? { type: refType, id: refId } : null;
  const crumbs = [{ label: "Tasks", href: "/tasks" }, { label: "New" }];
  if (!activeBranch)
    return (
      <>
        <PageHeader title="New task" breadcrumbs={crumbs} />
        <Alert tone="warning" title="Choose a branch first">
          A task belongs to a branch. Pick the branch in the top bar.
        </Alert>
      </>
    );
  const error = (key: string) => errors[key] || undefined;
  return (
    <>
      <PageHeader title="New task" breadcrumbs={crumbs} />
      <FormLayout
        dirty={form.title !== "" || form.description !== ""}
        pending={mutation.isPending}
        submitLabel="Create task"
        onCancel={() => router.push("/tasks")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems = taskProblems(form);
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            { path: "/tasks", body: taskBody(id, activeBranch.id, form, ref) },
            {
              onSuccess: (created) => {
                toast.success(`Task “${created.title}” created`);
                router.push(taskRoute(created.id));
              },
              onError: (failure) => {
                const fields = fieldErrorsOf(failure);
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection
          title="Task"
          description={`At ${activeBranch.code} · ${activeBranch.name}. The person or role gets a notification.`}
        >
          {ref ? (
            <p className="text-sm md:col-span-2">
              About:{" "}
              <Link href={docLink(ref.type, ref.id)} className="underline underline-offset-2">
                {DOC_REF_TYPE_LABELS[ref.type]}
              </Link>
            </p>
          ) : null}
          <Field
            id="task-title"
            label="What needs doing"
            required
            error={error("title")}
            className="md:col-span-2"
          >
            <Input
              {...describedBy("task-title", error("title"))}
              value={form.title}
              maxLength={160}
              onChange={(event) => set({ title: event.target.value })}
            />
          </Field>
          <Field id="task-description" label="Details" className="md:col-span-2">
            <Textarea
              id="task-description"
              value={form.description}
              maxLength={2000}
              onChange={(event) => set({ description: event.target.value })}
            />
          </Field>
          <Field id="task-priority" label="Priority">
            <SelectControl
              id="task-priority"
              value={form.priority}
              onChange={(value) => set({ priority: value as TaskPriority })}
              options={priorityOptions}
              placeholder="Priority"
            />
          </Field>
          <Field id="task-due" label="Due" hint="Dhaka time. Optional." error={error("dueAt")}>
            <Input
              {...describedBy("task-due", error("dueAt"))}
              type="datetime-local"
              value={form.dueAt}
              onChange={(event) => set({ dueAt: event.target.value })}
            />
          </Field>
          <AssigneeFields form={form} set={set} errors={errors} />
        </FormSection>
        <FormSection
          title="Checklist"
          description="Optional. Required items must be ticked before the task can be marked done."
        >
          <ChecklistEditor
            id="task-checklist"
            items={form.checklist}
            onChange={(checklist) => set({ checklist })}
            error={error("checklist")}
          />
        </FormSection>
      </FormLayout>
    </>
  );
}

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

// Recurring checklists ---------------------------------------------------------------------------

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

/** WFL-05: one recurring checklist (or a new one). */
export function TaskTemplateEditor({ id }: { id?: string }) {
  const template = useQuery({
    queryKey: workflowKeys.item("template", id ?? ""),
    queryFn: () => api.get<TaskTemplateDto>(`/task-templates/${id ?? ""}`),
    enabled: id !== undefined,
  });
  const crumbs = [{ label: "Recurring checklists", href: "/tasks/checklists" }];
  if (id === undefined) return <TemplateFormScreen crumbs={crumbs} />;
  if (template.isPending || template.isError)
    return (
      <>
        <PageHeader title="Recurring checklist" breadcrumbs={crumbs} />
        {template.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={template.error} onRetry={() => void template.refetch()} />
        )}
      </>
    );
  return (
    <TemplateFormScreen key={template.data.updatedAt} crumbs={crumbs} template={template.data} />
  );
}

function TemplateFormScreen({
  crumbs,
  template,
}: {
  crumbs: { label: string; href: string }[];
  template?: TaskTemplateDto;
}) {
  const router = useRouter();
  const branches = useAllBranches("active");
  const roles = useEveryRole("active");
  const mutation = useWorkflowMutation<TaskTemplateDto>();
  const [newId] = useState(uuidv7);
  const [initial] = useState<TemplateForm>(() =>
    template ? templateFormOf(template) : emptyTemplateForm(),
  );
  const [form, setForm] = useState<TemplateForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<TemplateForm>) => setForm((current) => ({ ...current, ...patch }));
  const error = (key: string) => errors[key] || undefined;
  return (
    <>
      <PageHeader
        title={template ? template.name : "New recurring checklist"}
        breadcrumbs={[...crumbs, { label: template ? template.name : "New" }]}
      />
      <FormLayout
        dirty={JSON.stringify(form) !== JSON.stringify(initial)}
        pending={mutation.isPending}
        submitLabel={template ? "Save checklist" : "Create checklist"}
        onCancel={() => router.push("/tasks/checklists")}
        error={<FormError message={errors.form || null} />}
        stickyActions
        onSubmit={(event) => {
          event.preventDefault();
          const problems = templateProblems(form);
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          const body = templateBody(form);
          mutation.mutate(
            template
              ? { method: "put", path: `/task-templates/${template.id}`, body }
              : { path: "/task-templates", body: { id: newId, ...body } },
            {
              onSuccess: (saved) => {
                toast.success(`Checklist “${saved.name}” saved`);
                router.push("/tasks/checklists");
              },
              onError: (failure) => {
                const fields = fieldErrorsOf(failure);
                setErrors(
                  Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) },
                );
              },
            },
          );
        }}
      >
        <FormSection title="Checklist">
          <Field id="tpl-name" label="Name" required error={error("name")}>
            <Input
              {...describedBy("tpl-name", error("name"))}
              value={form.name}
              maxLength={120}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
          <Field
            id="tpl-title"
            label="Task title"
            required
            hint="What each day's task is called."
            error={error("title")}
          >
            <Input
              {...describedBy("tpl-title", error("title"))}
              value={form.title}
              maxLength={160}
              onChange={(event) => set({ title: event.target.value })}
            />
          </Field>
          <Field id="tpl-description" label="Details" className="md:col-span-2">
            <Textarea
              id="tpl-description"
              value={form.description}
              maxLength={2000}
              onChange={(event) => set({ description: event.target.value })}
            />
          </Field>
          <Field id="tpl-priority" label="Priority">
            <SelectControl
              id="tpl-priority"
              value={form.priority}
              onChange={(value) => set({ priority: value as TaskPriority })}
              options={priorityOptions}
              placeholder="Priority"
            />
          </Field>
          <Field
            id="tpl-role"
            label="Given to"
            hint="Anyone with this role at the branch. Optional."
          >
            <SelectControl
              id="tpl-role"
              value={form.roleId}
              onChange={(roleId) => set({ roleId })}
              options={(roles.data ?? []).map((role) => ({ value: role.id, label: role.name }))}
              placeholder="Nobody in particular"
              noneLabel="Nobody in particular"
            />
          </Field>
          <SwitchRow
            id="tpl-active"
            label="Active"
            description="An inactive checklist makes no new tasks."
            checked={form.isActive}
            onCheckedChange={(isActive) => set({ isActive })}
          />
        </FormSection>
        <FormSection title="When" description="Dhaka time.">
          <Field id="tpl-recurrence" label="Repeats" required>
            <SelectControl
              id="tpl-recurrence"
              value={form.recurrence}
              onChange={(value) => set({ recurrence: value as TaskRecurrence })}
              options={TASK_RECURRENCES.map((value) => ({
                value,
                label: RECURRENCE_LABELS[value],
              }))}
              placeholder="Repeats"
            />
          </Field>
          {form.recurrence === "weekly" ? (
            <Field id="tpl-weekday" label="On" required error={error("weekday")}>
              <SelectControl
                id="tpl-weekday"
                value={form.weekday}
                onChange={(weekday) => set({ weekday })}
                options={WEEKDAYS.map((label, index) => ({ value: String(index), label }))}
                placeholder="Choose the weekday"
                invalid={Boolean(error("weekday"))}
              />
            </Field>
          ) : null}
          {form.recurrence === "monthly" ? (
            <Field
              id="tpl-monthDay"
              label="Day of the month"
              required
              hint="1 to 28."
              error={error("monthDay")}
            >
              <Input
                {...describedBy("tpl-monthDay", error("monthDay"))}
                value={form.monthDay}
                inputMode="numeric"
                className="max-w-32 tabular-nums"
                onChange={(event) => set({ monthDay: event.target.value })}
              />
            </Field>
          ) : null}
          <Field id="tpl-dueTime" label="Due at" required error={error("dueTime")}>
            <Input
              {...describedBy("tpl-dueTime", error("dueTime"))}
              type="time"
              value={form.dueTime}
              className="max-w-40"
              onChange={(event) => set({ dueTime: event.target.value })}
            />
          </Field>
          <div className="flex flex-col gap-2 md:col-span-2">
            <span className="text-sm font-medium">Branches</span>
            <span className="text-xs text-muted-foreground">None ticked: every active branch.</span>
            <CheckboxList
              id="tpl-branches"
              legend="Branches"
              columns
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
              value={form.branchIds}
              onChange={(branchIds) => set({ branchIds })}
            />
          </div>
        </FormSection>
        <FormSection
          title="Items"
          description="Required items must be ticked before the day's task can be marked done."
        >
          <ChecklistEditor
            id="tpl-checklist"
            items={form.checklist}
            onChange={(checklist) => set({ checklist })}
            error={error("checklist")}
          />
        </FormSection>
      </FormLayout>
    </>
  );
}

// Completion -------------------------------------------------------------------------------------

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
