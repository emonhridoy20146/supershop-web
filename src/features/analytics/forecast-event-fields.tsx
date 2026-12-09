"use client";

import {
  FORECAST_EVENT_KIND_LABELS,
  FORECAST_EVENT_KINDS,
  FORECAST_EVENT_RECURRENCES,
  type ForecastEventRecurrence,
} from "@supershop/shared";
import { Field } from "@/components/form/field";
import { FormSection } from "@/components/form/form-layout";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import {
  HIJRI_MONTH_OPTIONS,
  MONTH_OPTIONS,
  RECURRENCE_FIELDS,
  RECURRENCE_OPTIONS,
  type EventForm,
  type EventProblems,
} from "./forecast-model";
import { MultiPick } from "./multi-pick";

const RECURRENCE_HINTS: Readonly<Record<ForecastEventRecurrence, string>> = {
  once: "A one-off: a campaign, a strike, a flood.",
  hijri: "",
  yearly: "The same date every year, e.g. Pohela Boishakh on 14 April.",
  monthly: "The same day every month, e.g. payday. A day the month lacks means its last day.",
  dated:
    "Lunar-solar festivals such as Durga Puja: enter each year's dates on the event's Dates tab.",
};

type Shown = (key: keyof EventProblems) => string | undefined;

/** The inputs the chosen kind of date needs. */
function RuleFields({
  form,
  onChange,
  shown,
  disabled,
}: {
  form: EventForm;
  onChange: (form: EventForm) => void;
  shown: Shown;
  disabled?: boolean;
}) {
  const used = new Set(RECURRENCE_FIELDS[form.recurrence]);
  const set = (patch: Partial<EventForm>) => onChange({ ...form, ...patch });
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {used.has("startsOn") ? (
        <Field id="event-starts" label="First day" required error={shown("startsOn")}>
          <Input
            id="event-starts"
            type="date"
            value={form.startsOn}
            disabled={disabled}
            onChange={(event) => set({ startsOn: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("endsOn") ? (
        <Field id="event-ends" label="Last day" required error={shown("endsOn")}>
          <Input
            id="event-ends"
            type="date"
            value={form.endsOn}
            disabled={disabled}
            onChange={(event) => set({ endsOn: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("hijriMonth") ? (
        <Field id="event-hijri-month" label="Hijri month" required error={shown("hijriMonth")}>
          <SelectControl
            id="event-hijri-month"
            value={form.hijriMonth}
            disabled={disabled}
            onChange={(hijriMonth) => set({ hijriMonth })}
            placeholder="Choose the month"
            options={HIJRI_MONTH_OPTIONS}
            invalid={Boolean(shown("hijriMonth"))}
          />
        </Field>
      ) : null}
      {used.has("hijriDay") ? (
        <Field id="event-hijri-day" label="Hijri day" required error={shown("hijriDay")}>
          <Input
            id="event-hijri-day"
            inputMode="numeric"
            value={form.hijriDay}
            disabled={disabled}
            onChange={(event) => set({ hijriDay: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("month") ? (
        <Field id="event-month" label="Month" required error={shown("month")}>
          <SelectControl
            id="event-month"
            value={form.month}
            disabled={disabled}
            onChange={(month) => set({ month })}
            placeholder="Choose the month"
            options={MONTH_OPTIONS}
            invalid={Boolean(shown("month"))}
          />
        </Field>
      ) : null}
      {used.has("dayOfMonth") ? (
        <Field id="event-day" label="Day of the month" required error={shown("dayOfMonth")}>
          <Input
            id="event-day"
            inputMode="numeric"
            value={form.dayOfMonth}
            disabled={disabled}
            onChange={(event) => set({ dayOfMonth: event.target.value })}
          />
        </Field>
      ) : null}
      {used.has("lengthDays") ? (
        <Field id="event-length" label="Days it lasts" required error={shown("lengthDays")}>
          <Input
            id="event-length"
            inputMode="numeric"
            value={form.lengthDays}
            disabled={disabled}
            onChange={(event) => set({ lengthDays: event.target.value })}
          />
        </Field>
      ) : null}
    </div>
  );
}

export function EventFields({
  form,
  onChange,
  problems,
  showProblems,
  disabled,
}: {
  form: EventForm;
  onChange: (form: EventForm) => void;
  problems: EventProblems;
  showProblems: boolean;
  disabled?: boolean;
}) {
  const branches = useAllBranches("active");
  const categories = useAllCategories();
  const shown = (key: keyof EventProblems) => (showProblems ? problems[key] : undefined);
  return (
    <>
      <FormSection title="Event">
        <Field id="event-name" label="Name" required error={shown("name")}>
          <Input
            id="event-name"
            value={form.name}
            maxLength={80}
            disabled={disabled}
            onChange={(event) => onChange({ ...form, name: event.target.value })}
          />
        </Field>
        <Field id="event-kind" label="Kind" required>
          <SelectControl
            id="event-kind"
            value={form.kind}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                ...form,
                kind: FORECAST_EVENT_KINDS.find((kind) => kind === next) ?? form.kind,
              })
            }
            placeholder="Choose a kind"
            options={FORECAST_EVENT_KINDS.map((kind) => ({
              value: kind,
              label: FORECAST_EVENT_KIND_LABELS[kind],
            }))}
          />
        </Field>
        <Field
          id="event-recurrence"
          label="Falls"
          required
          hint={
            form.recurrence === "hijri"
              ? "Worked out from the Hijri calendar each year; confirm the dates after the moon sighting."
              : RECURRENCE_HINTS[form.recurrence]
          }
        >
          <SelectControl
            id="event-recurrence"
            value={form.recurrence}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                ...form,
                recurrence:
                  FORECAST_EVENT_RECURRENCES.find((recurrence) => recurrence === next) ??
                  form.recurrence,
              })
            }
            placeholder="Choose how it falls"
            options={RECURRENCE_OPTIONS}
          />
        </Field>
        <RuleFields form={form} onChange={onChange} shown={shown} disabled={disabled} />
        <Field
          id="event-uplift"
          label="Change in demand (%)"
          required
          hint="40 means 40 % more than a usual day; -20 means 20 % less. From −90 to +500."
          error={shown("uplift")}
        >
          <Input
            id="event-uplift"
            inputMode="decimal"
            value={form.uplift}
            disabled={disabled}
            onChange={(event) => onChange({ ...form, uplift: event.target.value })}
          />
        </Field>
      </FormSection>
      <FormSection
        title="Build-up and wind-down"
        description="Demand often rises in the days before (shopping for Eid) and settles after. The build-up rises day by day to its change on the day before; the wind-down starts at its change the day after and fades."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="event-ramp-up-days" label="Build-up days" error={shown("rampUpDays")}>
            <Input
              id="event-ramp-up-days"
              inputMode="numeric"
              value={form.rampUpDays}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampUpDays: event.target.value })}
            />
          </Field>
          <Field
            id="event-ramp-up"
            label="Change on the day before (%)"
            hint="Empty: no change."
            error={shown("rampUp")}
          >
            <Input
              id="event-ramp-up"
              inputMode="decimal"
              value={form.rampUp}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampUp: event.target.value })}
            />
          </Field>
          <Field id="event-ramp-down-days" label="Wind-down days" error={shown("rampDownDays")}>
            <Input
              id="event-ramp-down-days"
              inputMode="numeric"
              value={form.rampDownDays}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampDownDays: event.target.value })}
            />
          </Field>
          <Field
            id="event-ramp-down"
            label="Change on the day after (%)"
            hint="Often negative: pantries are full."
            error={shown("rampDown")}
          >
            <Input
              id="event-ramp-down"
              inputMode="decimal"
              value={form.rampDown}
              disabled={disabled}
              onChange={(event) => onChange({ ...form, rampDown: event.target.value })}
            />
          </Field>
        </div>
      </FormSection>
      <FormSection
        title="Applies to"
        description="Leave a list empty for every branch or every product. A category takes in the categories below it."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="event-branches" label="Branches">
            <MultiPick
              id="event-branches"
              label="Branches"
              noun={{ one: "branch", many: "branches" }}
              options={(branches.data ?? []).map((branch) => ({
                value: branch.id,
                label: branch.name,
                hint: branch.code,
              }))}
              value={form.branchIds}
              onChange={(branchIds) => onChange({ ...form, branchIds })}
              loading={branches.isPending}
            />
          </Field>
          <Field id="event-categories" label="Products">
            <MultiPick
              id="event-categories"
              label="Products"
              noun={{ one: "category", many: "categories" }}
              options={categoryOptions(categories.data ?? [])}
              value={form.categoryIds}
              onChange={(categoryIds) => onChange({ ...form, categoryIds })}
              loading={categories.isPending}
            />
          </Field>
        </div>
        <Field id="event-note" label="Note" error={shown("note")}>
          <Textarea
            id="event-note"
            rows={3}
            maxLength={500}
            value={form.note}
            disabled={disabled}
            onChange={(event) => onChange({ ...form, note: event.target.value })}
          />
        </Field>
        <SwitchRow
          id="event-active"
          label="Active"
          description="Off keeps the event but the forecast ignores it."
          checked={form.isActive}
          onCheckedChange={(isActive) => onChange({ ...form, isActive })}
        />
      </FormSection>
    </>
  );
}
