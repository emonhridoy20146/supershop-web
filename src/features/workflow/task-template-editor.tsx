"use client";

import {
  TASK_RECURRENCES,
  uuidv7,
  type TaskPriority,
  type TaskRecurrence,
  type TaskTemplateDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CheckboxList, SelectControl, SwitchRow } from "@/features/settings/form-controls";
import {
  errorMessage,
  fieldErrorsOf,
  useAllBranches,
  useEveryRole,
} from "@/features/settings/common";
import { api } from "@/lib/api";
import { useWorkflowMutation, workflowKeys } from "./api";
import {
  emptyTemplateForm,
  RECURRENCE_LABELS,
  templateBody,
  templateFormOf,
  templateProblems,
  WEEKDAYS,
  type TemplateForm,
} from "./model";
import { ChecklistEditor, priorityOptions } from "./task-form-parts";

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
