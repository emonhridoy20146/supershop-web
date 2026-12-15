"use client";

import {
  birthDateSchema,
  businessDateOf,
  customerLabel,
  normalizeBdPhone,
  uuidv7,
  type CustomerDto,
} from "@supershop/shared";
import {
  emptyGuardian,
  guardianOf,
  guardianProblems,
  isGuardianRequired,
  type GuardianForm,
} from "@supershop/pos-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { changedValues } from "@/features/settings/form-values";
import { ApiError } from "@/lib/api";
import { useAllCustomerGroups, useCustomer, useCustomerMutation } from "./api";
import { asksGuardian } from "./customer-form-model";
import { GuardianFields } from "./guardian-fields";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

/** CUS-01: a customer's contact details; addresses are kept on the customer page. */
export function CustomerForm({
  customer,
  initialText,
  onCreated,
  onCancel,
}: {
  customer?: CustomerDto;
  /** What was typed in a picker: a phone number goes to the phone, else to the name (05 §6a). */
  initialText?: string;
  /** Where a new customer goes once added; their page by default (05 §6a quick-create). */
  onCreated?: (created: { id: string; name: string; phone: string | null }) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const typedPhone = /^[+\d][\d\s-]{5,}$/.test(initialText?.trim() ?? "");
  const groups = useAllCustomerGroups("active");
  const mutation = useCustomerMutation();
  const current = customer ?? null;
  const [id] = useState(() => current?.id ?? uuidv7());
  const [addressId] = useState(() => uuidv7());
  const [name, setName] = useState(
    // D-276: the name as given; a customer known only by a number has none yet.
    current ? (current.givenName ?? "") : initialText && !typedPhone ? initialText.trim() : "",
  );
  const [phone, setPhone] = useState(
    current?.phone ?? (initialText && typedPhone ? initialText.replace(/[\s-]/g, "") : ""),
  );
  const [email, setEmail] = useState(current?.email ?? "");
  const [birthDate, setBirthDate] = useState(current?.birthDate ?? "");
  const [groupId, setGroupId] = useState(current?.group?.id ?? "");
  const [consent, setConsent] = useState(current?.marketingConsent ?? false);
  const [loyalty, setLoyalty] = useState(current?.loyaltyConsent ?? false);
  const [guardian, setGuardian] = useState<GuardianForm>(emptyGuardian);
  const [guardianErrors, setGuardianErrors] = useState<Partial<Record<keyof GuardianForm, string>>>(
    {},
  );
  const [serverAsks, setServerAsks] = useState(false);
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [addressLine, setAddressLine] = useState("");
  const [area, setArea] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const touch = () => setTouched(true);
  const needsGuardian = asksGuardian({
    birthDate,
    today: businessDateOf(new Date()),
    serverAsks,
    before: {
      marketing: current?.marketingConsent ?? false,
      loyalty: current?.loyaltyConsent ?? false,
    },
    now: { marketing: consent, loyalty },
  });

  const submit = () => {
    const problems: Record<string, string> = {};
    const normalized = phone.trim() ? normalizeBdPhone(phone) : null;
    // D-276: a mobile number alone is enough; the name can be added later.
    if (!name.trim() && !normalized) problems.name = "Enter a name or a mobile number";
    if (phone.trim() && normalized === null)
      problems.phone = "Enter a Bangladeshi mobile number, e.g. 01712 345678";
    if (birthDate && !birthDateSchema.safeParse(birthDate).success)
      problems.birthDate = "Enter a date of birth in the past";
    const missing = needsGuardian ? guardianProblems(guardian) : {};
    setErrors(problems);
    setGuardianErrors(missing);
    if (Object.keys(problems).length > 0 || Object.keys(missing).length > 0) return;
    setFormError(null);
    const body = {
      name: name.trim() || null,
      phone: normalized,
      email: email.trim() || null,
      birthDate: birthDate || null,
      groupId: groupId || null,
      marketingConsent: consent,
      loyaltyConsent: loyalty,
      notes: notes.trim() || null,
    };
    const guardianBody = needsGuardian ? { guardian: guardianOf(guardian) } : {};
    const request = current
      ? {
          method: "patch" as const,
          path: `/customers/${current.id}`,
          body: {
            ...changedValues(body, {
              ...current,
              name: current.givenName,
              groupId: current.group?.id ?? null,
              loyaltyConsent: current.loyaltyConsent ?? false,
            }),
            ...guardianBody,
            ifUnmodifiedSince: current.updatedAt,
          },
        }
      : {
          method: "post" as const,
          path: "/customers",
          body: {
            id,
            ...body,
            ...guardianBody,
            addresses: addressLine.trim()
              ? [
                  {
                    id: addressId,
                    label: "Home",
                    line: addressLine.trim(),
                    area: area.trim() || null,
                    isDefault: true,
                  },
                ]
              : [],
          },
        };
    if (current && Object.keys(request.body).length === 1) {
      router.push(`/customers/${current.id}`);
      return;
    }
    mutation.mutate(request, {
      onSuccess: () => {
        setSaved(true);
        const label = customerLabel(body.name, body.phone);
        toast.success(current ? "Customer saved" : `${label} added`);
        if (!current && onCreated) onCreated({ id, name: label, phone: body.phone });
        else router.push(`/customers/${id}`);
      },
      onError: (error) => {
        if (isGuardianRequired(error)) {
          setServerAsks(true);
          setFormError("This customer is under the guardian age: enter the parent or guardian.");
          return;
        }
        if (error instanceof ApiError)
          setErrors(
            Object.fromEntries(
              error.fieldErrors.map((issue) => [
                issue.path.startsWith("addresses") ? "address" : issue.path,
                issue.message,
              ]),
            ),
          );
        setFormError(
          isStale(error)
            ? "Someone else changed this customer. Reload the page and try again."
            : errorMessage(error),
        );
      },
    });
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel={current ? "Save customer" : "Add customer"}
      onCancel={
        onCancel ?? (() => router.push(current ? `/customers/${current.id}` : "/customers"))
      }
      error={<FormError message={formError} />}
    >
      <FormSection title="Contact" description="The phone number finds the customer at the till.">
        <Field
          id="customer-name"
          label="Name"
          hint="Can be left empty when the customer gives a mobile number; add it later."
          error={errors.name}
        >
          <Input
            id="customer-name"
            value={name}
            onChange={(event) => {
              touch();
              setName(event.target.value);
            }}
            maxLength={120}
            autoComplete="off"
            aria-invalid={errors.name ? true : undefined}
          />
        </Field>
        <Field
          id="customer-phone"
          label="Mobile number"
          hint="Unique per customer; SMS receipts and points go to it."
          error={errors.phone}
        >
          <Input
            id="customer-phone"
            value={phone}
            onChange={(event) => {
              touch();
              setErrors((all) => ({ ...all, phone: "" }));
              setPhone(event.target.value);
            }}
            inputMode="tel"
            autoComplete="off"
            placeholder="01XXXXXXXXX"
            className="tabular-nums"
            aria-invalid={errors.phone ? true : undefined}
          />
        </Field>
        <Field id="customer-email" label="Email" error={errors.email}>
          <Input
            id="customer-email"
            type="email"
            value={email}
            onChange={(event) => {
              touch();
              setEmail(event.target.value);
            }}
            maxLength={200}
            autoComplete="off"
            aria-invalid={errors.email ? true : undefined}
          />
        </Field>
        <Field
          id="customer-birthDate"
          label="Date of birth"
          hint="For birthday offers. Optional."
          error={errors.birthDate}
        >
          <Input
            id="customer-birthDate"
            type="date"
            value={birthDate}
            max={businessDateOf(new Date())}
            onChange={(event) => {
              touch();
              setBirthDate(event.target.value);
            }}
            aria-invalid={errors.birthDate ? true : undefined}
          />
        </Field>
        <Field id="customer-group" label="Group" error={errors.groupId}>
          <WithQuickCreate
            entity="customerGroup"
            onCreated={(created) => {
              const value = created.id;
              touch();
              setGroupId(value);
            }}
          >
            <SelectControl
              id="customer-group"
              value={groupId}
              onChange={(value) => {
                touch();
                setGroupId(value);
              }}
              placeholder="No group"
              noneLabel="No group"
              options={(groups.data ?? []).map((group) => ({ value: group.id, label: group.name }))}
            />
          </WithQuickCreate>
        </Field>
        <div className="md:col-span-2">
          <SwitchRow
            id="customer-consent"
            label="Agrees to marketing messages"
            description="Offers by SMS and email. Receipts and points messages are sent either way."
            checked={consent}
            onCheckedChange={(value) => {
              touch();
              setConsent(value);
            }}
          />
        </div>
        <div className="md:col-span-2">
          <SwitchRow
            id="customer-loyalty"
            label="Joins the loyalty programme"
            description="Earns points on purchases. With the consent rule on, points need this."
            checked={loyalty}
            onCheckedChange={(value) => {
              touch();
              setLoyalty(value);
            }}
          />
        </div>
        {needsGuardian ? (
          <div className="md:col-span-2">
            <GuardianFields
              idPrefix="customer"
              value={guardian}
              onChange={(value) => {
                touch();
                setGuardian(value);
              }}
              errors={guardianErrors}
            />
          </div>
        ) : null}
        <Field id="customer-notes" label="Notes" className="md:col-span-2">
          <Textarea
            id="customer-notes"
            value={notes}
            onChange={(event) => {
              touch();
              setNotes(event.target.value);
            }}
            maxLength={1000}
            rows={2}
          />
        </Field>
      </FormSection>
      {current ? null : (
        <FormSection title="Address" description="Optional; for home delivery. Add more later.">
          <Field
            id="customer-address"
            label="Address"
            error={errors.address}
            className="md:col-span-2"
          >
            <Input
              id="customer-address"
              value={addressLine}
              onChange={(event) => {
                touch();
                setAddressLine(event.target.value);
              }}
              maxLength={300}
              placeholder="House, road, village or ward"
            />
          </Field>
          <Field id="customer-area" label="Area">
            <Input
              id="customer-area"
              value={area}
              onChange={(event) => {
                touch();
                setArea(event.target.value);
              }}
              maxLength={120}
              placeholder="e.g. Gaibandha Sadar"
            />
          </Field>
        </FormSection>
      )}
    </FormLayout>
  );
}

export function CustomerNew() {
  return (
    <>
      <PageHeader
        title="Add customer"
        breadcrumbs={[{ label: "Customers", href: "/customers" }, { label: "New" }]}
      />
      <CustomerForm />
    </>
  );
}

export function CustomerEdit({ id }: { id: string }) {
  const customer = useCustomer(id);
  const crumbs = [{ label: "Customers", href: "/customers" }];
  if (customer.isPending || customer.isError)
    return (
      <>
        <PageHeader title="Edit customer" breadcrumbs={crumbs} />
        {customer.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={customer.error} onRetry={() => void customer.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Edit ${customer.data.name}`}
        breadcrumbs={[
          ...crumbs,
          { label: customer.data.name, href: `/customers/${id}` },
          { label: "Edit" },
        ]}
      />
      <CustomerForm key={customer.data.id} customer={customer.data} />
    </>
  );
}
