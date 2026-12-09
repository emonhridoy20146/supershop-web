"use client";

import { CAMPAIGN_PLACEHOLDERS, MESSAGE_CHANNEL_LABELS, MESSAGE_CHANNELS } from "@supershop/shared";
import { useRef } from "react";
import { describedBy, Field } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { partsText } from "@/features/settings/sms-text";
import { useCouponPromotions } from "./api";
import { PLACEHOLDER_HINTS, placeholderTypos, previewOf, type MessageForm } from "./model";

/** The longest message the API takes. */
const TEXT_MAX = 600;

/**
 * MKT-03/04: channel, text with placeholders and a live preview, and an optional personal coupon.
 * Shared by campaigns and automations.
 */
export function MessageFields({
  prefix,
  form,
  set,
  problems,
}: {
  prefix: string;
  form: MessageForm;
  set: (patch: Partial<MessageForm>) => void;
  problems: Partial<Record<keyof MessageForm, string>>;
}) {
  const promotions = useCouponPromotions();
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const typos = placeholderTypos(form.text);
  const insert = (name: string) => {
    const box = textRef.current;
    const token = `{${name}}`;
    const start = box?.selectionStart ?? form.text.length;
    const end = box?.selectionEnd ?? form.text.length;
    set({ text: `${form.text.slice(0, start)}${token}${form.text.slice(end)}` });
    window.requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + token.length, start + token.length);
    });
  };
  const promotionOptions = (promotions.data ?? []).map((promotion) => ({
    value: promotion.id,
    label: promotion.name,
  }));
  const preview = previewOf(form.text);
  return (
    <>
      <Field id={`${prefix}-channel`} label="Send by" required error={problems.channel}>
        <SelectControl
          id={`${prefix}-channel`}
          value={form.channel}
          onChange={(value) =>
            set({ channel: MESSAGE_CHANNELS.find((channel) => channel === value) ?? form.channel })
          }
          options={MESSAGE_CHANNELS.map((channel) => ({
            value: channel,
            label: MESSAGE_CHANNEL_LABELS[channel],
          }))}
          placeholder="Choose"
        />
      </Field>
      {form.channel === "sms" ? (
        <div />
      ) : (
        <SwitchRow
          id={`${prefix}-fallback`}
          label="Fall back to SMS"
          description="When the customer cannot get it this way (no app, no e-mail, not on WhatsApp)."
          checked={form.fallbackToSms}
          onCheckedChange={(fallbackToSms) => set({ fallbackToSms })}
        />
      )}
      {form.channel === "email" ? (
        <Field
          id={`${prefix}-subject`}
          label="Subject"
          error={problems.subject}
          className="md:col-span-2"
        >
          <Input
            {...describedBy(`${prefix}-subject`, problems.subject)}
            value={form.subject}
            maxLength={120}
            onChange={(event) => set({ subject: event.target.value })}
          />
        </Field>
      ) : null}
      <div className="flex flex-col gap-2 md:col-span-2">
        <Field
          id={`${prefix}-text`}
          label="Message"
          required
          error={
            typos.length > 0
              ? `Unknown placeholder: ${typos.map((name) => `{${name}}`).join(", ")}`
              : problems.text
          }
          hint={
            form.channel === "sms" ? partsText(preview || " ") : `${form.text.length} / ${TEXT_MAX}`
          }
        >
          <Textarea
            {...describedBy(`${prefix}-text`, typos.length > 0 ? "typo" : problems.text)}
            ref={textRef}
            value={form.text}
            maxLength={TEXT_MAX}
            rows={4}
            onChange={(event) => set({ text: event.target.value })}
          />
        </Field>
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Insert a placeholder"
        >
          <span className="text-xs text-muted-foreground">Insert:</span>
          {CAMPAIGN_PLACEHOLDERS.map((name) => (
            <Button
              key={name}
              type="button"
              variant="outline"
              size="sm"
              title={PLACEHOLDER_HINTS[name]}
              aria-label={`Insert the ${PLACEHOLDER_HINTS[name]}`}
              onClick={() => insert(name)}
            >
              {`{${name}}`}
            </Button>
          ))}
        </div>
        <section
          className="flex flex-col gap-1 rounded-md border bg-muted/40 p-3"
          aria-labelledby={`${prefix}-preview`}
        >
          <h3 id={`${prefix}-preview`} className="text-xs font-medium text-muted-foreground">
            What a customer reads (sample values)
          </h3>
          {form.channel === "email" && form.subject.trim() ? (
            <p className="text-sm font-medium">{previewOf(form.subject)}</p>
          ) : null}
          <p className="text-sm whitespace-pre-line break-words" aria-live="polite">
            {preview || "Write the message to see it here."}
          </p>
        </section>
      </div>
      <Field
        id={`${prefix}-promotion`}
        label="Personal coupon"
        hint="Each customer gets their own code for this promotion; put {coupon} in the text."
        error={problems.promotionId}
      >
        <SelectControl
          id={`${prefix}-promotion`}
          value={form.promotionId}
          onChange={(promotionId) => set({ promotionId })}
          noneLabel="No coupon"
          options={promotionOptions}
          placeholder={promotions.isPending ? "Loading promotions…" : "No coupon"}
        />
      </Field>
      {form.promotionId ? (
        <Field
          id={`${prefix}-valid`}
          label="Coupon valid for (days)"
          error={problems.couponValidDays}
        >
          <Input
            id={`${prefix}-valid`}
            type="number"
            min={1}
            max={365}
            value={form.couponValidDays}
            onChange={(event) => set({ couponValidDays: event.target.value })}
          />
        </Field>
      ) : (
        <div />
      )}
    </>
  );
}
