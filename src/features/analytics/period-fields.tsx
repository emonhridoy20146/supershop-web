"use client";

import { addBusinessDays, businessDateOf } from "@supershop/shared";
import { Field } from "@/components/form/field";
import { Input } from "@/components/ui/input";
import { SelectControl } from "@/features/settings/form-controls";

const MONTH_PREFIX = "YYYY-MM".length;
const LAST_7 = 6;
const LAST_30 = 29;
const LAST_90 = 89;

function periodPresets(today: string) {
  const yesterday = addBusinessDays(today, -1);
  const monthStart = `${today.slice(0, MONTH_PREFIX)}-01`;
  const lastMonthEnd = addBusinessDays(monthStart, -1);
  return [
    { value: "today", label: "Today", from: today, to: today },
    { value: "yesterday", label: "Yesterday", from: yesterday, to: yesterday },
    { value: "7", label: "Last 7 days", from: addBusinessDays(yesterday, -LAST_7), to: yesterday },
    {
      value: "30",
      label: "Last 30 days",
      from: addBusinessDays(yesterday, -LAST_30),
      to: yesterday,
    },
    {
      value: "90",
      label: "Last 90 days",
      from: addBusinessDays(yesterday, -LAST_90),
      to: yesterday,
    },
    { value: "month", label: "This month", from: monthStart, to: today },
    {
      value: "last-month",
      label: "Last month",
      from: `${lastMonthEnd.slice(0, MONTH_PREFIX)}-01`,
      to: lastMonthEnd,
    },
    {
      value: "year",
      label: "This year",
      from: `${today.slice(0, "YYYY".length)}-01-01`,
      to: today,
    },
  ];
}

/** The days asked about: two labelled dates and common periods (analytics screens). */
export function PeriodFields({
  from,
  to,
  stock,
  onChange,
}: {
  from: string;
  to: string;
  stock: boolean;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const presets = periodPresets(businessDateOf(new Date()));
  const current = presets.find((preset) => preset.from === from && preset.to === to);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[10rem_10rem_12rem]">
        <Field id="analytics-from" label="From">
          <Input
            id="analytics-from"
            type="date"
            value={from}
            max={to}
            onChange={(event) => event.target.value && onChange({ from: event.target.value, to })}
          />
        </Field>
        <Field id="analytics-to" label="To">
          <Input
            id="analytics-to"
            type="date"
            value={to}
            min={from}
            onChange={(event) => event.target.value && onChange({ from, to: event.target.value })}
          />
        </Field>
        <div className="col-span-2 sm:col-span-1">
          <Field id="analytics-period" label="Period">
            <SelectControl
              id="analytics-period"
              value={current?.value ?? ""}
              onChange={(value) => {
                const preset = presets.find((item) => item.value === value);
                if (preset) onChange({ from: preset.from, to: preset.to });
              }}
              placeholder="Your own dates"
              options={presets.map((preset) => ({ value: preset.value, label: preset.label }))}
            />
          </Field>
        </div>
      </div>
      {stock ? (
        <p className="text-xs text-muted-foreground">
          Stock is as it stood at the end of each day.
        </p>
      ) : null}
    </div>
  );
}
