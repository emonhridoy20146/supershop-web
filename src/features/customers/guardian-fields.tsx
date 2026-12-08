"use client";

import { GUARDIAN_RELATIONSHIPS } from "@supershop/shared";
import { GUARDIAN_RELATIONSHIP_OPTIONS, type GuardianForm } from "@supershop/pos-ui";
import { describedBy, Field } from "@/components/form/field";
import { Input } from "@/components/ui/input";
import { SelectControl } from "@/features/settings/form-controls";

/**
 * CUS-13 (D-197): the parent or guardian giving consent for a customer under the guardian age:
 * name, mobile and how they are related, kept with the consent record.
 */
export function GuardianFields({
  idPrefix,
  value,
  onChange,
  errors,
}: {
  idPrefix: string;
  value: GuardianForm;
  onChange: (value: GuardianForm) => void;
  errors: Partial<Record<keyof GuardianForm, string>>;
}) {
  const id = (field: keyof GuardianForm) => `${idPrefix}-guardian-${field}`;
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-warning/50 bg-warning-soft p-3">
      <legend className="px-1 text-sm font-medium">Parent or guardian giving consent</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={id("name")} label="Guardian's name" required error={errors.name}>
          <Input
            {...describedBy(id("name"), errors.name)}
            value={value.name}
            maxLength={120}
            autoComplete="off"
            onChange={(event) => onChange({ ...value, name: event.target.value })}
          />
        </Field>
        <Field id={id("phone")} label="Guardian's mobile" required error={errors.phone}>
          <Input
            {...describedBy(id("phone"), errors.phone)}
            value={value.phone}
            inputMode="tel"
            autoComplete="off"
            maxLength={20}
            placeholder="01XXXXXXXXX"
            onChange={(event) => onChange({ ...value, phone: event.target.value })}
          />
        </Field>
        <Field
          id={id("relationship")}
          label="Relationship"
          required
          error={errors.relationship}
          className="sm:col-span-2"
        >
          <SelectControl
            id={id("relationship")}
            value={value.relationship}
            onChange={(choice) =>
              onChange({
                ...value,
                relationship: GUARDIAN_RELATIONSHIPS.find((entry) => entry === choice) ?? "",
              })
            }
            options={GUARDIAN_RELATIONSHIP_OPTIONS}
            placeholder="Choose"
            invalid={Boolean(errors.relationship)}
          />
        </Field>
      </div>
    </fieldset>
  );
}
