"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Field, FormError } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { api, ApiError } from "@/lib/api";
import { privacyKeys } from "./model";

/** Every privacy write refreshes the privacy lists and pages and the audit trail. */
export function usePrivacyMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown; branchId?: string | null }) =>
      api.post<T>(
        input.path,
        input.body,
        input.branchId === undefined ? {} : { branchId: input.branchId },
      ),
    onSuccess: () =>
      Promise.all(
        [privacyKeys.all, ["audit"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
}

/** Field messages from a validation error, the API's first one per field; else the form's. */
export function formErrorsOf(failure: unknown): Record<string, string> {
  const fields: Record<string, string> =
    failure instanceof ApiError
      ? Object.fromEntries(
          [...failure.fieldErrors].reverse().map((issue) => [issue.path, issue.message]),
        )
      : {};
  return Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) };
}

/** The status the API answers when someone saved a newer version first. */
const HTTP_CONFLICT = 409;

/** An edit refused because the register entry changed meanwhile (`409 STALE`). */
export const isStaleEdit = (failure: unknown): boolean =>
  failure instanceof ApiError && failure.status === HTTP_CONFLICT;

/** A titled block of free text on a privacy page; nothing when the text is empty. */
export function TextBlock({ id, title, text }: { id: string; title: string; text: string | null }) {
  if (!text) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      <p className="text-sm break-words whitespace-pre-line">{text}</p>
    </section>
  );
}

/** A dialog step that needs only a written reason or note. */
export function NoteStepForm({
  title,
  description,
  label,
  submitLabel,
  emptyMessage,
  maxLength,
  destructive,
  pending,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  description: ReactNode;
  label: string;
  submitLabel: string;
  emptyMessage: string;
  maxLength: number;
  destructive?: boolean;
  pending: boolean;
  onSubmit: (text: string, fail: (message: string) => void) => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return setProblem(emptyMessage);
        setProblem(null);
        onSubmit(text.trim(), setProblem);
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {children}
      <Field id="privacy-step-text" label={label} required>
        <Textarea
          id="privacy-step-text"
          value={text}
          maxLength={maxLength}
          rows={4}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={destructive ? "destructive" : "default"}
          disabled={pending}
          aria-busy={pending}
        >
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
