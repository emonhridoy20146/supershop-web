"use client";

import {
  PAYMENT_ACCOUNT_METHODS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  type PaymentAccount,
  type PaymentAccountMethod,
  type PaymentMethod,
} from "@supershop/shared";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SelectControl } from "./form-controls";

/** ORG-07: which payment methods the counters take; cash always. */
export function MethodsEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly PaymentMethod[];
  onChange: (value: PaymentMethod[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset id={id} className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
      <legend className="sr-only">Payment methods taken</legend>
      {PAYMENT_METHODS.map((method) => {
        const checked = value.includes(method);
        return (
          <label
            key={method}
            className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/50"
          >
            <Checkbox
              checked={checked}
              disabled={disabled || method === "cash"}
              onCheckedChange={(next) =>
                onChange(
                  next === true
                    ? PAYMENT_METHODS.filter((entry) => entry === method || value.includes(entry))
                    : value.filter((entry) => entry !== method),
                )
              }
            />
            {PAYMENT_METHOD_LABELS[method]}
            {method === "cash" ? (
              <span className="text-xs text-muted-foreground">(always)</span>
            ) : null}
          </label>
        );
      })}
    </fieldset>
  );
}

/** ORG-07: merchant wallet numbers, bank accounts and card terminals shown to customers. */
export function AccountsEditor({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: readonly PaymentAccount[];
  onChange: (value: PaymentAccount[]) => void;
  disabled?: boolean;
}) {
  const update = (index: number, patch: Partial<PaymentAccount>) =>
    onChange(value.map((entry, at) => (at === index ? { ...entry, ...patch } : entry)));
  return (
    <div id={id} className="flex flex-col gap-2">
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">No merchant numbers or accounts yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {value.map((account, index) => (
            <li
              key={index}
              className="grid grid-cols-1 gap-2 rounded-md border p-2 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
              <SelectControl
                id={`${id}-method-${index}`}
                ariaLabel="Method"
                value={account.method}
                onChange={(method) => update(index, { method: method as PaymentAccountMethod })}
                placeholder="Method"
                options={PAYMENT_ACCOUNT_METHODS.map((method) => ({
                  value: method,
                  label: PAYMENT_METHOD_LABELS[method],
                }))}
                disabled={disabled}
              />
              <Input
                aria-label="Label"
                placeholder="e.g. bKash merchant"
                value={account.label}
                maxLength={60}
                onChange={(event) => update(index, { label: event.target.value })}
                disabled={disabled}
              />
              <Input
                aria-label="Number"
                placeholder="01XXXXXXXXX or account no."
                value={account.number}
                maxLength={40}
                onChange={(event) => update(index, { number: event.target.value })}
                className="font-mono"
                disabled={disabled}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${account.label || "account"}`}
                onClick={() => onChange(value.filter((_, at) => at !== index))}
                disabled={disabled}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button
          variant="outline"
          size="sm"
          disabled={disabled || value.length >= 20}
          onClick={() => onChange([...value, { method: "bkash", label: "", number: "" }])}
        >
          <Plus aria-hidden />
          Add a number or account
        </Button>
      </div>
    </div>
  );
}
