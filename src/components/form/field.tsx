"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";

/**
 * One form field: label, optional hint, the error under the control, required mark
 * (docs/05-design-system.md §6 FormField). The control gets `aria-describedby` from the caller
 * via `describedBy(id)`.
 */
export function Field({
  id,
  label,
  hint,
  error,
  required = false,
  className,
  children,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span className="ml-0.5 text-destructive-strong" aria-hidden>
            *
          </span>
        ) : null}
      </Label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** `aria-describedby`/`aria-invalid` for a control inside `<Field>`. */
export function describedBy(id: string, error?: string) {
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : `${id}-hint`,
  } as const;
}

/**
 * Puts the API's field errors under the matching fields (05 §7); returns the message to show
 * above the form when the error is not about a single field.
 */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
  /** API paths that belong to a differently named form field, e.g. `defaultVatRateBp`. */
  aliases: Readonly<Record<string, Path<T>>> = {},
): string | null {
  if (!(error instanceof ApiError)) return "Something went wrong. Try again.";
  let unmatched = false;
  let focused = false;
  const issues = error.fieldErrors;
  for (const issue of issues) {
    // Nested paths ("openingHours.2.closes") land on the nested control of a listed field.
    const field =
      aliases[issue.path] ??
      (fields.some((name) => name === issue.path || issue.path.startsWith(`${name}.`))
        ? (issue.path as Path<T>)
        : undefined);
    if (field) {
      // The first field error takes focus so it is in view on a long form.
      setError(field, { type: "server", message: issue.message }, { shouldFocus: !focused });
      focused = true;
    } else unmatched = true;
  }
  if (issues.length > 0 && !unmatched) return null;
  return error.message;
}

export function FormError({
  message,
  requestId,
}: {
  message: string | null;
  requestId?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // A save bar can be far below the message on a long form: bring it into view.
  useEffect(() => {
    if (message) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [message]);
  if (!message) return null;
  return (
    <div ref={ref} className="scroll-mt-20">
      <Alert tone="destructive" title={message}>
        {requestId ? (
          <span className="text-xs text-muted-foreground">Reference {requestId}</span>
        ) : null}
      </Alert>
    </div>
  );
}
