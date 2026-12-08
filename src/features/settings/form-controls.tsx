"use client";

import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";

/** Radix Select cannot hold an empty value; "" (nothing chosen) is shown as this option. */
const NONE = "__none";

/** A select whose "" value means "not set" and can be chosen again with `noneLabel`. */
export function SelectControl({
  id,
  value,
  onChange,
  options,
  placeholder,
  noneLabel,
  disabled,
  invalid,
  describedById,
  ariaLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  placeholder: string;
  noneLabel?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedById?: string;
  /** For a select without a visible <Field> label (toolbars). */
  ariaLabel?: string;
}) {
  return (
    <Select
      // Always controlled: "" shows the placeholder, so clearing the value clears the select.
      value={value === "" && noneLabel ? NONE : value}
      onValueChange={(next) => onChange(next === NONE ? "" : next)}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedById}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel ? <SelectItem value={NONE}>{noneLabel}</SelectItem> : null}
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A labelled on/off setting row. */
export function SwitchRow({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: {
  id: string;
  label: string;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 rounded-md border p-3", className)}>
      <label htmlFor={id} className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description ? <span className="text-xs text-muted-foreground">{description}</span> : null}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </div>
  );
}

/**
 * A group of labelled checkboxes (roles, branches). Rows are full-width labels so the whole row
 * is the touch target (05 §5).
 */
export function CheckboxList({
  legend,
  options,
  value,
  onChange,
  disabled,
  error,
  id,
  empty,
  columns = false,
}: {
  legend: string;
  options: readonly {
    value: string;
    label: ReactNode;
    description?: ReactNode;
    disabled?: boolean;
  }[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
  error?: string | undefined;
  id: string;
  empty?: ReactNode;
  /** Two columns from 640 px for short labels. */
  columns?: boolean;
}) {
  const selected = new Set(value);
  return (
    <fieldset
      className="flex min-w-0 flex-col gap-2"
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <legend className="sr-only">{legend}</legend>
      {options.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
      <div className={cn("grid grid-cols-1 gap-2", columns && "sm:grid-cols-2")}>
        {options.map((option) => {
          const optionId = `${id}-${option.value}`;
          const checked = selected.has(option.value);
          return (
            <label
              key={option.value}
              htmlFor={optionId}
              className={cn(
                "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors duration-150 hover:bg-muted/50",
                checked && "border-primary/50 bg-primary/5",
                (disabled || option.disabled) &&
                  "cursor-not-allowed opacity-60 hover:bg-transparent",
              )}
            >
              <Checkbox
                id={optionId}
                checked={checked}
                disabled={disabled || option.disabled}
                onCheckedChange={(next) =>
                  onChange(
                    next === true
                      ? [...value, option.value]
                      : value.filter((item) => item !== option.value),
                  )
                }
                className="mt-0.5"
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium">{option.label}</span>
                {option.description ? (
                  <span className="text-xs text-muted-foreground">{option.description}</span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
