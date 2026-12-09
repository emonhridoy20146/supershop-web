"use client";

import { TASK_PRIORITIES } from "@supershop/shared";
import { Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { useEveryRole } from "@/features/settings/common";
import { newChecklistItem, TASK_PRIORITY, type ChecklistDraft, type TaskForm } from "./model";
import { canFindPeople, PersonPicker } from "./people";

/** Rows of a checklist being typed: label, required, remove; Enter in the last row adds one. */
export function ChecklistEditor({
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
export function AssigneeFields({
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

export const priorityOptions = TASK_PRIORITIES.map((value) => ({
  value,
  label: TASK_PRIORITY[value].label,
}));
