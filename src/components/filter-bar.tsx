"use client";

import { addBusinessDays, businessDateOf } from "@supershop/shared";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { useDebouncedValue } from "@/lib/use-debounced-value";

/** Radix Select cannot hold an empty value; "" (no filter) is shown as this option. */
const ANY = "__any";

export interface SelectFilter {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { value: string; label: string }[];
  readonly onChange: (value: string) => void;
}

export interface DateRangeFilter {
  readonly from: string;
  readonly to: string;
  readonly onChange: (range: { from: string; to: string }) => void;
}

function presets(): { label: string; from: string; to: string }[] {
  const today = businessDateOf(new Date());
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = addBusinessDays(monthStart, -1);
  return [
    { label: "Today", from: today, to: today },
    { label: "Yesterday", from: addBusinessDays(today, -1), to: addBusinessDays(today, -1) },
    { label: "Last 7 days", from: addBusinessDays(today, -6), to: today },
    { label: "This month", from: monthStart, to: today },
    { label: "Last month", from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
  ];
}

function SearchBox({
  value,
  onChange,
  placeholder,
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Leaves room for a date range on the same row. */
  compact?: boolean;
}) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedValue(text, 250);
  const ref = useRef<HTMLInputElement>(null);
  const emit = useEffectEvent((next: string) => {
    if (next !== value) onChange(next);
  });

  useEffect(() => {
    emit(debounced);
  }, [debounced]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key === "/" && !typing) {
        event.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      className={cn(
        "relative min-w-0 basis-full sm:flex-1 sm:basis-auto",
        compact ? "sm:max-w-64" : "sm:max-w-sm",
      )}
    >
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        ref={ref}
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="pl-9"
      />
    </div>
  );
}

function FilterControls({
  filters,
  dateRange,
}: {
  filters: readonly SelectFilter[];
  dateRange?: DateRangeFilter | undefined;
}) {
  return (
    <>
      {dateRange ? (
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-2">
            <Input
              type="date"
              aria-label="From date"
              value={dateRange.from}
              max={dateRange.to || undefined}
              onChange={(event) =>
                dateRange.onChange({ from: event.target.value, to: dateRange.to })
              }
              className="sm:w-40"
            />
            <span className="text-muted-foreground" aria-hidden>
              –
            </span>
            <Input
              type="date"
              aria-label="To date"
              value={dateRange.to}
              min={dateRange.from || undefined}
              onChange={(event) =>
                dateRange.onChange({ from: dateRange.from, to: event.target.value })
              }
              className="sm:w-40"
            />
          </div>
          <Select
            value=""
            onValueChange={(label) => {
              const preset = presets().find((item) => item.label === label);
              if (preset) dateRange.onChange({ from: preset.from, to: preset.to });
            }}
          >
            <SelectTrigger className="sm:w-36" aria-label="Date presets">
              <SelectValue placeholder="Presets" />
            </SelectTrigger>
            <SelectContent>
              {presets().map((preset) => (
                <SelectItem key={preset.label} value={preset.label}>
                  {preset.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      {filters.map((filter) => (
        <Select
          key={filter.key}
          value={filter.value === "" ? ANY : filter.value}
          onValueChange={(value) => filter.onChange(value === ANY ? "" : value)}
        >
          <SelectTrigger className="sm:w-40" aria-label={filter.label}>
            <SelectValue placeholder={filter.label} />
          </SelectTrigger>
          <SelectContent>
            {filter.options.map((option) => (
              <SelectItem key={option.value} value={option.value === "" ? ANY : option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
    </>
  );
}

/**
 * Search (debounced 250 ms, "/" to focus), select filters, a date range with presets, and Clear
 * (05 §6). Inline from 640 px; a "Filters" sheet on phones (05 §5).
 */
export function FilterBar({
  search,
  filters = [],
  dateRange,
  activeCount = 0,
  onClear,
  extra,
}: {
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
  filters?: readonly SelectFilter[];
  dateRange?: DateRangeFilter;
  activeCount?: number;
  onClear?: () => void;
  extra?: ReactNode;
}) {
  const hasFilters = filters.length > 0 || dateRange !== undefined;
  return (
    <div data-slot="filter-bar" className="flex flex-wrap items-center gap-2">
      {search ? <SearchBox {...search} compact={dateRange !== undefined} /> : null}
      {hasFilters ? (
        <>
          <div className="hidden sm:contents">
            <FilterControls filters={filters} dateRange={dateRange} />
          </div>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" className="sm:hidden">
                <SlidersHorizontal aria-hidden />
                Filters{activeCount > 0 ? ` (${activeCount})` : ""}
              </Button>
            </SheetTrigger>
            <SheetContent side="bottom">
              <SheetTitle className="text-base font-semibold">Filters</SheetTitle>
              <SheetDescription className="sr-only">Narrow down the list</SheetDescription>
              <div className="flex flex-col gap-3">
                <FilterControls filters={filters} dateRange={dateRange} />
              </div>
            </SheetContent>
          </Sheet>
        </>
      ) : null}
      {extra}
      {onClear && activeCount > 0 ? (
        <Button variant="ghost" onClick={onClear}>
          <X aria-hidden />
          Clear
        </Button>
      ) : null}
    </div>
  );
}
