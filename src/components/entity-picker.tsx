"use client";

import { Check, ChevronsUpDown, ScanLine } from "lucide-react";
import { lazy, Suspense, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Skeleton } from "@/components/ui/misc";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { QuickCreatedRef, QuickCreateEntity } from "@/features/quick-create/core";
import { cn } from "@/lib/cn";
import { useDebouncedValue } from "@/lib/use-debounced-value";

/** A keyboard-wedge scanner types much faster than a person and ends with Enter (08 §9). */
const SCAN_KEY_INTERVAL_MS = 35;
const SCAN_MIN_LENGTH = 6;

/**
 * Async searchable picker for products, customers, suppliers … (05 §6). Typing searches after
 * 250 ms; a barcode scan (fast keystrokes ending in Enter) is looked up exactly with `onScan`.
 */
export function EntityPicker<T>({
  id,
  value,
  onChange,
  search,
  onScan,
  getKey,
  renderOption,
  renderValue,
  placeholder,
  queryKey,
  invalid,
  disabled,
  create,
}: {
  id?: string;
  value: T | null;
  onChange: (value: T | null) => void;
  search: (q: string) => Promise<readonly T[]>;
  onScan?: (code: string) => Promise<T | null>;
  getKey: (item: T) => string;
  renderOption: (item: T) => ReactNode;
  renderValue: (item: T) => ReactNode;
  placeholder: string;
  queryKey: readonly unknown[];
  invalid?: boolean;
  disabled?: boolean;
  /**
   * 05 §6a: a "+" beside the picker that creates the record in a dialog and selects it. The new
   * record is found with `search` (by its SKU, phone or name) and matched on `getKey`.
   */
  create?: QuickCreatePick;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const q = useDebouncedValue(query.trim(), 250);
  const keyTimes = useRef<number[]>([]);
  const results = useQuery({
    queryKey: [...queryKey, "picker", q],
    queryFn: () => search(q),
    enabled: open,
    staleTime: 15_000,
  });

  const looksLikeScan = (): boolean => {
    const times = keyTimes.current;
    if (times.length < SCAN_MIN_LENGTH) return false;
    const recent = times.slice(-SCAN_MIN_LENGTH);
    return recent.every(
      (time, index) => index === 0 || time - (recent[index - 1] ?? time) <= SCAN_KEY_INTERVAL_MS,
    );
  };

  const picker = (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          disabled={disabled}
          className={cn(
            "w-full justify-between font-normal",
            !value && "text-muted-foreground",
            invalid && "border-destructive",
          )}
        >
          <span className="truncate">{value ? renderValue(value) : placeholder}</span>
          <ChevronsUpDown className="opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              setScanMessage(null);
            }}
            placeholder={onScan ? "Search or scan a barcode…" : "Search…"}
            onKeyDown={(event) => {
              if (event.key.length === 1)
                keyTimes.current = [...keyTimes.current.slice(-20), performance.now()];
              if (event.key === "Enter" && onScan && looksLikeScan()) {
                event.preventDefault();
                const code = query.trim();
                keyTimes.current = [];
                void onScan(code).then((found) => {
                  if (found) {
                    onChange(found);
                    setQuery("");
                    setOpen(false);
                  } else {
                    setScanMessage(`No match for scanned code ${code}`);
                  }
                });
              }
            }}
          />
          <CommandList>
            {scanMessage ? (
              <p
                role="alert"
                className="flex items-center gap-2 px-3 py-2 text-sm text-destructive-strong"
              >
                <ScanLine className="size-4" aria-hidden />
                {scanMessage}
              </p>
            ) : null}
            {results.isPending ? (
              <div className="flex flex-col gap-2 p-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-3/4" />
              </div>
            ) : (
              <>
                <CommandEmpty>
                  {results.isError ? "The search failed. Try again." : "Nothing found."}
                </CommandEmpty>
                <CommandGroup>
                  {(results.data ?? []).map((item) => {
                    const key = getKey(item);
                    const selected = value !== null && getKey(value) === key;
                    return (
                      <CommandItem
                        key={key}
                        value={key}
                        onSelect={() => {
                          onChange(selected ? null : item);
                          setOpen(false);
                        }}
                      >
                        <Check className={cn(selected ? "opacity-100" : "opacity-0")} aria-hidden />
                        {renderOption(item)}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
  if (!create || disabled) return picker;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">{picker}</div>
      {/* The "+" and everything behind it load on demand (05 §6a, §11). */}
      <Suspense fallback={null}>
        <LazyPickerCreateSlot
          create={create}
          initialText={query.trim() || undefined}
          search={search}
          getKey={getKey}
          onChange={onChange}
        />
      </Suspense>
    </div>
  );
}

const LazyPickerCreateSlot = lazy(async () => ({
  default: (await import("@/features/quick-create/picker-slot")).PickerCreateSlot,
})) as <T>(props: PickerCreateSlotProps<T>) => ReactNode;

type PickerCreateSlotProps<T> = Parameters<
  typeof import("@/features/quick-create/picker-slot").PickerCreateSlot<T>
>[0];

/** Which record a picker creates, and which of its keys the new record has. */
export interface QuickCreatePick {
  readonly entity: QuickCreateEntity;
  /** The picker key of the new record; its id by default (a product picker uses the variant). */
  readonly key?: (created: QuickCreatedRef) => string;
}

/** Product pickers keyed by variant id (CatalogSearchResultDto). */
export const CREATE_PRODUCT: QuickCreatePick = {
  entity: "product",
  key: (created) => created.variantId ?? created.id,
};
export const CREATE_SUPPLIER: QuickCreatePick = { entity: "supplier" };
export const CREATE_CUSTOMER: QuickCreatePick = { entity: "customer" };
