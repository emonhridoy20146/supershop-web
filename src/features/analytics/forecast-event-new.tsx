"use client";

import { businessDateOf, uuidv7 } from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/form/field";
import { FormLayout } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { useForecastEventMutation } from "./forecast-api";
import { emptyEvent, eventBody, eventProblems } from "./forecast-model";
import { errorText, EVENTS } from "./forecast-event-parts";
import { EventFields } from "./forecast-event-fields";

export function EventNew() {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const [form, setForm] = useState(() => emptyEvent(businessDateOf(new Date())));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { create } = useForecastEventMutation();
  const problems = eventProblems(form);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setError(null);
    create.mutate(eventBody(id, form), {
      onSuccess: (saved) => {
        toast.success(`Added “${saved.name}”`);
        router.push(`${EVENTS}/${saved.id}`);
      },
      onError: (caught) => setError(errorText(caught)),
    });
  };
  return (
    <>
      <PageHeader
        title="New forecast event"
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Forecast events", href: EVENTS },
          { label: "New" },
        ]}
        description="The forecast picks the event up on its next run."
      />
      <FormLayout
        onSubmit={submit}
        dirty
        pending={create.isPending}
        submitLabel="Add the event"
        onCancel={() => router.push(EVENTS)}
        error={<FormError message={error} />}
      >
        <EventFields form={form} onChange={setForm} problems={problems} showProblems={tried} />
      </FormLayout>
    </>
  );
}
