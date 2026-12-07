"use client";

import { Star } from "lucide-react";
import { Field } from "@/components/form/field";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { NPS_SCORES, STAR_LABELS, STAR_RATINGS, type AnswerForm } from "./feedback-model";

const COMMENT_MAX = 1000;

/** One choice of a radio group drawn as a button; the native radio keeps arrow keys working. */
function Choice({
  name,
  value,
  checked,
  label,
  onSelect,
  children,
  className,
}: {
  name: string;
  value: number;
  checked: boolean;
  label: string;
  onSelect: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className="relative">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
        aria-label={label}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={cn(
          "flex h-11 cursor-pointer sm:h-10 items-center justify-center rounded-md border text-sm font-medium tabular-nums transition-colors",
          "hover:bg-accent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
          className,
        )}
      >
        {children}
      </span>
    </label>
  );
}

/** MKT-10: score, stars and a comment, for the public link and for staff. */
export function AnswerFields({
  prefix,
  form,
  set,
}: {
  prefix: string;
  form: AnswerForm;
  set: (patch: Partial<AnswerForm>) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          How likely are you to recommend us to a friend?
        </legend>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
          {NPS_SCORES.map((score) => (
            <Choice
              key={score}
              name={`${prefix}-nps`}
              value={score}
              checked={form.nps === score}
              label={`${score} out of 10`}
              onSelect={() => set({ nps: score })}
            >
              {score}
            </Choice>
          ))}
        </div>
        <div className="flex justify-between text-xs text-muted-foreground" aria-hidden>
          <span>0 — not at all</span>
          <span>10 — certainly</span>
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">How was your visit?</legend>
        <div className="flex gap-1.5">
          {STAR_RATINGS.map((stars) => (
            <Choice
              key={stars}
              name={`${prefix}-rating`}
              value={stars}
              checked={form.rating === stars}
              label={STAR_LABELS[stars]}
              onSelect={() => set({ rating: stars })}
              className="w-11"
            >
              <Star
                className={cn(
                  "size-5",
                  form.rating !== null && stars <= form.rating && "fill-current",
                )}
              />
            </Choice>
          ))}
        </div>
      </fieldset>
      <Field id={`${prefix}-comment`} label="Anything to tell us?" hint="Optional.">
        <Textarea
          id={`${prefix}-comment`}
          value={form.comment}
          maxLength={COMMENT_MAX}
          rows={3}
          onChange={(event) => set({ comment: event.target.value })}
        />
      </Field>
    </div>
  );
}
