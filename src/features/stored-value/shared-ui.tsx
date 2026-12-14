"use client";

import {
  COLLECTION_METHODS,
  formatBdPhone,
  GIFT_CARD_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  type CollectionMethod,
  type CustomerDto,
  type GiftCardStatus,
} from "@supershop/shared";
import { EntityPicker, CREATE_CUSTOMER } from "@/components/entity-picker";
import { describedBy, Field } from "@/components/form/field";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCustomers } from "./api";
import { GIFT_CARD_STATUS_TONES } from "./model";

export function CardStatus({ status }: { status: GiftCardStatus }) {
  return <Badge tone={GIFT_CARD_STATUS_TONES[status]}>{GIFT_CARD_STATUS_LABELS[status]}</Badge>;
}

export const methodLabel = (method: CollectionMethod) => PAYMENT_METHOD_LABELS[method];

/** How the money was taken, and its reference when not cash. */
export function MethodFields({
  prefix,
  method,
  reference,
  onMethod,
  onReference,
  error,
  label = "Paid by",
}: {
  prefix: string;
  method: CollectionMethod;
  reference: string;
  onMethod: (method: CollectionMethod) => void;
  onReference: (reference: string) => void;
  error?: string | undefined;
  label?: string;
}) {
  return (
    <>
      <Field id={`${prefix}-method`} label={label} required>
        <SelectControl
          id={`${prefix}-method`}
          value={method}
          onChange={(value) =>
            onMethod(COLLECTION_METHODS.find((entry) => entry === value) ?? method)
          }
          options={COLLECTION_METHODS.map((value) => ({ value, label: methodLabel(value) }))}
          placeholder="Choose"
        />
      </Field>
      {method === "cash" ? (
        <div className="hidden sm:block" />
      ) : (
        <Field
          id={`${prefix}-reference`}
          label="Transaction or approval reference"
          required
          error={error}
        >
          <Input
            {...describedBy(`${prefix}-reference`, error)}
            value={reference}
            maxLength={60}
            autoComplete="off"
            className="font-mono"
            onChange={(event) => onReference(event.target.value)}
          />
        </Field>
      )}
    </>
  );
}

export function CustomerField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: CustomerDto | null;
  onChange: (customer: CustomerDto | null) => void;
}) {
  return (
    <Field id={id} label={label} hint={hint}>
      <EntityPicker<CustomerDto>
        create={CREATE_CUSTOMER}
        id={id}
        value={value}
        onChange={onChange}
        search={searchCustomers}
        getKey={(entry) => entry.id}
        renderOption={(entry) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{entry.name}</span>
            <span className="text-xs text-muted-foreground">
              <span className="font-mono">{entry.code}</span>
              {entry.phone ? ` · ${formatBdPhone(entry.phone)}` : ""}
            </span>
          </span>
        )}
        renderValue={(entry) => entry.name}
        placeholder="Search customers"
        queryKey={["customers", `${id}-picker`]}
      />
    </Field>
  );
}
