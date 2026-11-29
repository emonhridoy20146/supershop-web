"use client";

import { CASH_DENOMINATIONS_PAISA, denominationTotal } from "@supershop/shared";
import { Money } from "@/components/money";
import { Input } from "@/components/ui/input";

/** Counts keyed by the denomination in taka ("1000" … "1"), as the API takes them. */
export type Counts = Readonly<Record<string, number>>;

export function countsTotal(counts: Counts) {
  return denominationTotal(
    Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0)),
  );
}

/**
 * Cash counted note by note (POS-11, docs/07 §10.3): one row per Bangladeshi note and coin,
 * with the line amount and the total. Used to open and close shifts.
 */
export function DenominationCount({
  id,
  counts,
  onChange,
  disabled,
}: {
  id: string;
  counts: Counts;
  onChange: (counts: Counts) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <ul
        className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2"
        aria-label="Notes and coins"
      >
        {CASH_DENOMINATIONS_PAISA.map((value) => {
          const key = String(value / 100);
          const count = counts[key] ?? 0;
          return (
            <li key={key} className="grid grid-cols-[3.5rem_5rem_minmax(0,1fr)] items-center gap-2">
              <label htmlFor={`${id}-${key}`} className="text-sm font-medium tabular-nums">
                ৳{key}
              </label>
              <Input
                id={`${id}-${key}`}
                inputMode="numeric"
                value={count === 0 ? "" : String(count)}
                placeholder="0"
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, "").slice(0, 5);
                  onChange({ ...counts, [key]: digits === "" ? 0 : Number(digits) });
                }}
                onFocus={(event) => event.target.select()}
                className="text-right tabular-nums"
                aria-label={`Number of ৳${key} ${value >= 1000 ? "notes" : "notes or coins"}`}
                disabled={disabled}
              />
              <span className="truncate text-right text-xs text-muted-foreground">
                {count > 0 ? <Money value={denominationTotal({ [key]: count })} /> : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="flex items-baseline justify-end gap-2 border-t pt-2 text-sm">
        <span className="text-muted-foreground">Counted</span>
        <Money value={countsTotal(counts)} className="text-base font-semibold" />
      </p>
    </div>
  );
}
