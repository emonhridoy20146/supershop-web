"use client";

import { uuidv7, type WebhookWithSecretDto } from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/form/field";
import { FormLayout } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { errorMessage } from "@/features/settings/common";
import { SecretDialog } from "@/features/settings/secret-dialog";
import { useIntegrationMutation, WEBHOOKS } from "./api";
import { EMPTY_WEBHOOK, webhookBody, webhookProblems, type WebhookForm } from "./webhook-model";
import { WebhookFields } from "./webhook-fields";

export function WebhookNew() {
  const router = useRouter();
  const mutation = useIntegrationMutation<WebhookWithSecretDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<WebhookForm>(EMPTY_WEBHOOK);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [created, setCreated] = useState<WebhookWithSecretDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = webhookProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<WebhookForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  return (
    <>
      <PageHeader
        title="Add webhook"
        breadcrumbs={[{ label: "Webhooks", href: WEBHOOKS }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (Object.keys(problems).length > 0) {
            setFormError("Check the fields marked in red.");
            return;
          }
          setFormError(null);
          mutation.mutate(
            { method: "post", path: "/webhook-endpoints", body: webhookBody(id, form) },
            {
              onSuccess: (webhook) => setCreated(webhook),
              onError: (error) => {
                setId(uuidv7());
                setFormError(errorMessage(error));
              },
            },
          );
        }}
        dirty={touched && !created}
        pending={mutation.isPending}
        submitLabel="Add webhook"
        onCancel={() => router.push(WEBHOOKS)}
        error={<FormError message={formError} />}
      >
        <WebhookFields form={form} set={set} shown={shown} />
      </FormLayout>
      <SecretDialog
        open={created !== null}
        onOpenChange={(open) => {
          if (!open && created) router.push(`${WEBHOOKS}/${created.id}`);
        }}
        title={`Webhook ${created?.name ?? ""} added`}
        description="The receiving system uses this secret to check that each event really comes from SuperShop."
        secret={created?.secret ?? null}
        what="signing secret"
        advice="You will not see this secret again. If it is lost, rotate it on the webhook's page and give the receiver the new one."
      />
    </>
  );
}
