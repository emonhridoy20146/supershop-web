"use client";

import {
  paisa,
  RFM_PRESETS,
  SEGMENT_CONDITION_LABELS,
  SEGMENT_CREDIT_STATES,
  type SegmentCondition,
} from "@supershop/shared";
import { Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Field } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckboxList, SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { cn } from "@/lib/cn";
import type { useConditionChoices } from "./api";
import {
  applyRfmPreset,
  areasOf,
  conditionText,
  rfmPresetOf,
  SEGMENT_CREDIT_STATE_LABELS,
  wholeOrNull,
  type RfmPresetKey,
} from "./model";

type Choices = ReturnType<typeof useConditionChoices>;
type Of<T extends SegmentCondition["type"]> = Extract<SegmentCondition, { type: T }>;

const SCORES = ["1", "2", "3", "4", "5"].map((value) => ({ value, label: value }));
const RFM_PRESET_KEYS = Object.keys(RFM_PRESETS) as RfmPresetKey[];
const CUSTOM = "custom";
/** At most this many categories show before the list scrolls. */
const CATEGORY_BOX = "max-h-64 overflow-y-auto rounded-md border p-2";

function NumberField({
  id,
  label,
  value,
  onChange,
  hint,
  required,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  hint?: ReactNode;
  required?: boolean;
}) {
  return (
    <Field id={id} label={label} hint={hint} required={required}>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        value={value ?? ""}
        onChange={(event) => onChange(wholeOrNull(event.target.value))}
      />
    </Field>
  );
}

function DaysField({
  id,
  days,
  onChange,
}: {
  id: string;
  days: number;
  onChange: (days: number) => void;
}) {
  return (
    <NumberField
      id={id}
      label="Days"
      required
      value={days}
      onChange={(value) => onChange(value ?? 0)}
    />
  );
}

function RangeScore({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: readonly [number, number];
  onChange: (value: [number, number]) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="grid grid-cols-2 gap-2">
        <SelectControl
          id={`${id}-lo`}
          ariaLabel={`${label} from`}
          value={String(value[0])}
          onChange={(lo) => onChange([Number(lo), value[1]])}
          options={SCORES}
          placeholder="From"
        />
        <SelectControl
          id={`${id}-hi`}
          ariaLabel={`${label} to`}
          value={String(value[1])}
          onChange={(hi) => onChange([value[0], Number(hi)])}
          options={SCORES}
          placeholder="To"
        />
      </div>
    </fieldset>
  );
}

function AreasField({
  id,
  areas,
  onChange,
}: {
  id: string;
  areas: readonly string[];
  onChange: (areas: string[]) => void;
}) {
  const [text, setText] = useState(areas.join(", "));
  return (
    <Field
      id={id}
      label="Areas"
      required
      hint="Separate with commas, e.g. Mirpur, Uttara. Case does not matter."
    >
      <Input
        id={id}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          onChange(areasOf(event.target.value));
        }}
      />
    </Field>
  );
}

/** The fields of one condition. */
function ConditionFields({
  id,
  condition,
  onChange,
  choices,
}: {
  id: string;
  condition: SegmentCondition;
  onChange: (condition: SegmentCondition) => void;
  choices: Choices;
}) {
  const set = <T extends SegmentCondition>(current: T, patch: Partial<T>) =>
    onChange({ ...current, ...patch });
  switch (condition.type) {
    case "last_visit":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={`${id}-within`} label="Visited">
            <SelectControl
              id={`${id}-within`}
              value={condition.within ? "within" : "not"}
              onChange={(value) => set<Of<"last_visit">>(condition, { within: value === "within" })}
              options={[
                { value: "within", label: "In the last…" },
                { value: "not", label: "Not in the last… (or never)" },
              ]}
              placeholder="Choose"
            />
          </Field>
          <DaysField
            id={`${id}-days`}
            days={condition.days}
            onChange={(days) => set(condition, { days })}
          />
        </div>
      );
    case "frequency":
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <DaysField
            id={`${id}-days`}
            days={condition.days}
            onChange={(days) => set(condition, { days })}
          />
          <NumberField
            id={`${id}-min`}
            label="At least (bills)"
            value={condition.minBills}
            onChange={(minBills) => set<Of<"frequency">>(condition, { minBills })}
          />
          <NumberField
            id={`${id}-max`}
            label="At most (bills)"
            value={condition.maxBills}
            onChange={(maxBills) => set<Of<"frequency">>(condition, { maxBills })}
          />
        </div>
      );
    case "spend":
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <DaysField
            id={`${id}-days`}
            days={condition.days}
            onChange={(days) => set(condition, { days })}
          />
          <Field id={`${id}-min`} label="At least">
            <MoneyInput
              id={`${id}-min`}
              value={condition.minPaisa}
              onChange={(minPaisa) => set<Of<"spend">>(condition, { minPaisa })}
            />
          </Field>
          <Field id={`${id}-max`} label="At most">
            <MoneyInput
              id={`${id}-max`}
              value={condition.maxPaisa}
              onChange={(maxPaisa) => set<Of<"spend">>(condition, { maxPaisa })}
            />
          </Field>
        </div>
      );
    case "rfm": {
      const preset = rfmPresetOf(condition);
      return (
        <div className="flex flex-col gap-3">
          <Field
            id={`${id}-preset`}
            label="Group"
            hint="5 is best: bought most recently, most often, for the most."
          >
            <SelectControl
              id={`${id}-preset`}
              value={preset ?? CUSTOM}
              onChange={(value) => {
                const key = RFM_PRESET_KEYS.find((entry) => entry === value);
                if (key) onChange(applyRfmPreset(key));
              }}
              options={[
                ...RFM_PRESET_KEYS.map((key) => ({ value: key, label: RFM_PRESETS[key].label })),
                { value: CUSTOM, label: "My own scores" },
              ]}
              placeholder="Choose"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <RangeScore
              id={`${id}-r`}
              label="Recency"
              value={condition.recency}
              onChange={(recency) => set<Of<"rfm">>(condition, { recency })}
            />
            <RangeScore
              id={`${id}-f`}
              label="Frequency"
              value={condition.frequency}
              onChange={(frequency) => set<Of<"rfm">>(condition, { frequency })}
            />
            <RangeScore
              id={`${id}-m`}
              label="Spend"
              value={condition.monetary}
              onChange={(monetary) => set<Of<"rfm">>(condition, { monetary })}
            />
          </div>
        </div>
      );
    }
    case "category_affinity":
      return (
        <div className="flex flex-col gap-3">
          <div className={CATEGORY_BOX}>
            <CheckboxList
              id={`${id}-categories`}
              legend="Categories"
              value={condition.categoryIds}
              onChange={(categoryIds) => set<Of<"category_affinity">>(condition, { categoryIds })}
              options={(choices.categories.data ?? []).map((category) => ({
                value: category.id,
                label: category.path.join(" › ") || category.name,
              }))}
              empty={
                choices.categories.isPending
                  ? "Loading categories…"
                  : "No categories to choose from."
              }
              columns
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <DaysField
              id={`${id}-days`}
              days={condition.days}
              onChange={(days) => set(condition, { days })}
            />
            <Field id={`${id}-spend`} label="Spent at least" hint="Sub-categories count too.">
              <MoneyInput
                id={`${id}-spend`}
                value={condition.minSpendPaisa}
                onChange={(value) =>
                  set<Of<"category_affinity">>(condition, { minSpendPaisa: value ?? paisa(0) })
                }
              />
            </Field>
          </div>
        </div>
      );
    case "area":
      return (
        <AreasField
          id={`${id}-areas`}
          areas={condition.areas}
          onChange={(areas) => set<Of<"area">>(condition, { areas })}
        />
      );
    case "credit_status":
      return (
        <CheckboxList
          id={`${id}-states`}
          legend="Credit status"
          value={condition.states}
          onChange={(states) =>
            set<Of<"credit_status">>(condition, {
              states: SEGMENT_CREDIT_STATES.filter((state) => states.includes(state)),
            })
          }
          options={SEGMENT_CREDIT_STATES.map((state) => ({
            value: state,
            label: SEGMENT_CREDIT_STATE_LABELS[state],
          }))}
          columns
        />
      );
    case "tier":
      return (
        <div className="flex flex-col gap-3">
          <CheckboxList
            id={`${id}-tiers`}
            legend="Tiers"
            value={condition.tierIds}
            onChange={(tierIds) => set<Of<"tier">>(condition, { tierIds })}
            options={(choices.tiers.data ?? []).map((tier) => ({
              value: tier.id,
              label: tier.name,
            }))}
            empty={choices.tiers.isPending ? "Loading tiers…" : "No tiers yet."}
            columns
          />
          <SwitchRow
            id={`${id}-none`}
            label="Also customers without a tier"
            checked={condition.includeNone}
            onCheckedChange={(includeNone) => set<Of<"tier">>(condition, { includeNone })}
          />
        </div>
      );
    case "customer_group":
      return (
        <CheckboxList
          id={`${id}-groups`}
          legend="Customer groups"
          value={condition.groupIds}
          onChange={(groupIds) => set<Of<"customer_group">>(condition, { groupIds })}
          options={(choices.groups.data ?? []).map((group) => ({
            value: group.id,
            label: group.name,
          }))}
          empty={choices.groups.isPending ? "Loading groups…" : "No customer groups yet."}
          columns
        />
      );
    case "home_branch":
      return (
        <CheckboxList
          id={`${id}-branches`}
          legend="Home branches"
          value={condition.branchIds}
          onChange={(branchIds) => set<Of<"home_branch">>(condition, { branchIds })}
          options={(choices.branches.data ?? []).map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
          empty={choices.branches.isPending ? "Loading branches…" : "No branches."}
          columns
        />
      );
    case "points_balance":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField
            id={`${id}-min`}
            label="At least (points)"
            value={condition.min}
            onChange={(min) => set<Of<"points_balance">>(condition, { min })}
          />
          <NumberField
            id={`${id}-max`}
            label="At most (points)"
            value={condition.max}
            onChange={(max) => set<Of<"points_balance">>(condition, { max })}
          />
        </div>
      );
    case "joined_within":
      return (
        <DaysField
          id={`${id}-days`}
          days={condition.days}
          onChange={(days) => set(condition, { days })}
        />
      );
  }
}

/** One condition as a card: its kind, its fields, what it means, and a remove button. */
export function ConditionCard({
  index,
  condition,
  onChange,
  onRemove,
  error,
  choices,
}: {
  index: number;
  condition: SegmentCondition;
  onChange: (condition: SegmentCondition) => void;
  onRemove: () => void;
  error: string | undefined;
  choices: Choices;
}) {
  const id = `seg-c${index}`;
  const title = SEGMENT_CONDITION_LABELS[condition.type];
  return (
    <li
      className={cn("flex flex-col gap-3 rounded-lg border p-3", error && "border-destructive")}
      aria-labelledby={`${id}-title`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span id={`${id}-title`} className="font-medium">
            {title}
          </span>
          <span className="text-sm text-muted-foreground">
            {conditionText(condition, choices.lookup)}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${title.toLowerCase()}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
      <ConditionFields id={id} condition={condition} onChange={onChange} choices={choices} />
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive-strong">
          {error}
        </p>
      ) : null}
    </li>
  );
}
