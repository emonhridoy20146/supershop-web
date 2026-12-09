"use client";

import {
  DOC_REF_TYPE_LABELS,
  uuidv7,
  type DocRefType,
  type TaskDto,
  type TaskPriority,
} from "@supershop/shared";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { useWorkflowMutation } from "./api";
import { docLink, emptyTaskForm, taskBody, taskProblems, type TaskForm } from "./model";
import { taskRoute } from "./task-parts";
import { AssigneeFields, ChecklistEditor, priorityOptions } from "./task-form-parts";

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
