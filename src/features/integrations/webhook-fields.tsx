"use client";

import { Field } from "@/components/form/field";
import { FormSection } from "@/components/form/form-layout";
import { ErrorState } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { CheckboxList, SwitchRow } from "@/features/settings/form-controls";
import { BranchChoice } from "./branch-choice";
import { useWebhookEvents } from "./api";
import { eventGroups, type WebhookForm } from "./webhook-model";

/** The events grouped by subject; one the person may not see cannot be ticked. */
function EventPicker({
  value,
  onChange,
  error,
}: {
  value: readonly string[];
  onChange: (events: string[]) => void;
  error: string | undefined;
}) {
  const { can } = useSession();
  const events = useWebhookEvents();
  if (events.isPending) return <Skeleton className="h-40 md:col-span-2" />;
  if (!events.data)
    return (
      <div className="md:col-span-2">
        <ErrorState error={events.error} onRetry={() => void events.refetch()} />
      </div>
    );
  const groups = eventGroups(events.data, (permission) => can(permission));
  return (
    <div className="flex flex-col gap-4 md:col-span-2">
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
      {groups.map((group) => {
        const keys = group.events.map((event) => event.key as string);
        return (
          <div key={group.label} className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">{group.label}</h3>
            <CheckboxList
              id={`hook-events-${group.label.toLowerCase().replaceAll(" ", "-")}`}
              legend={group.label}
              columns
              value={value.filter((event) => keys.includes(event))}
              onChange={(chosen) =>
                onChange([...value.filter((event) => !keys.includes(event)), ...chosen])
              }
              options={group.events.map((event) => ({
                value: event.key,
                label: event.label,
                description: event.allowed ? (
                  <span className="font-mono">{event.key}</span>
                ) : (
                  "You may not see these yourself"
                ),
                disabled: !event.allowed,
              }))}
            />
          </div>
        );
      })}
    </div>
  );
}

export function WebhookFields({
  form,
  set,
  shown,
}: {
  form: WebhookForm;
  set: (patch: Partial<WebhookForm>) => void;
  shown: (key: string) => string | undefined;
}) {
  return (
    <>
      <FormSection title="Where to send">
        <Field id="hook-name" label="Name" required error={shown("name")}>
          <Input
            id="hook-name"
            value={form.name}
            onChange={(event) => set({ name: event.target.value })}
            aria-invalid={Boolean(shown("name"))}
            placeholder="e.g. ERP"
          />
        </Field>
        <Field
          id="hook-url"
          label="Address"
          required
          hint="The receiving system's https:// address. It must answer with a 2xx status within 10 seconds."
          error={shown("url")}
        >
          <Input
            id="hook-url"
            type="url"
            inputMode="url"
            value={form.url}
            onChange={(event) => set({ url: event.target.value })}
            aria-invalid={Boolean(shown("url"))}
            placeholder="https://"
          />
        </Field>
        <div className="md:col-span-2">
          <SwitchRow
            id="hook-active"
            label="Send events"
            description="Turn off to stop sending for a while; events are not queued while it is off."
            checked={form.isActive}
            onCheckedChange={(isActive) => set({ isActive })}
          />
        </div>
      </FormSection>
      <FormSection title="Events" description="Only what you may see yourself can be sent.">
        <EventPicker
          value={form.events}
          onChange={(events) => set({ events })}
          error={shown("events")}
        />
      </FormSection>
      <FormSection
        title="Branches"
        description="Events that belong to no branch, such as product changes, are always sent."
      >
        <BranchChoice
          id="hook-branches"
          allBranches={form.allBranches}
          branchIds={form.branchIds}
          onChange={(patch) =>
            set({
              ...(patch.allBranches === undefined ? {} : { allBranches: patch.allBranches }),
              ...(patch.branchIds ? { branchIds: patch.branchIds } : {}),
            })
          }
          error={shown("branchIds")}
          allLabel="Every branch I work in"
          allDescription="Turn off to send only some branches' events."
        />
      </FormSection>
    </>
  );
}
