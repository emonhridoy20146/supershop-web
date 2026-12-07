"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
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
import { cn } from "@/lib/cn";

export interface PickOption {
  readonly value: string;
  readonly label: string;
  /** A second line (a branch code, a parent category). */
  readonly hint?: string;
}

/** "All branches", "Sadar", "3 branches". */
function summary(
  options: readonly PickOption[],
  value: readonly string[],
  noun: { one: string; many: string },
) {
  if (value.length === 0) return `All ${noun.many}`;
  if (value.length > 1) return `${value.length} ${noun.many}`;
  return options.find((option) => option.value === value[0])?.label ?? `1 ${noun.one}`;
}

/**
 * A searchable list of checkboxes in a popover: nothing ticked means "all". Used for the
 * workspace filters (branches, categories, brands …); Enter or Space ticks the highlighted row.
 */
export function MultiPick({
  id,
  label,
  noun,
  options,
  value,
  onChange,
  loading = false,
}: {
  id: string;
  label: string;
  noun: { one: string; many: string };
  options: readonly PickOption[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  loading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const chosen = new Set(value);
  const toggle = (option: string) =>
    onChange(chosen.has(option) ? value.filter((item) => item !== option) : [...value, option]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={`${label}: ${summary(options, value, noun)}`}
          className={cn("w-full justify-between font-normal", value.length > 0 && "border-primary")}
        >
          <span className="truncate">{summary(options, value, noun)}</span>
          <ChevronsUpDown className="opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command>
          <CommandInput placeholder={`Search ${noun.many}…`} aria-label={`Search ${noun.many}`} />
          <CommandList aria-label={label}>
            {loading ? (
              <div className="flex flex-col gap-2 p-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-3/4" />
              </div>
            ) : (
              <>
                <CommandEmpty>No {noun.many} match.</CommandEmpty>
                <CommandGroup>
                  {options.map((option) => (
                    <CommandItem
                      key={option.value}
                      value={`${option.label} ${option.hint ?? ""} ${option.value}`}
                      onSelect={() => toggle(option.value)}
                      aria-checked={chosen.has(option.value)}
                    >
                      <span
                        className={cn(
                          "grid size-4 shrink-0 place-content-center rounded-sm border",
                          chosen.has(option.value) &&
                            "border-primary bg-primary text-primary-foreground",
                        )}
                        aria-hidden
                      >
                        {chosen.has(option.value) ? <Check className="size-3" /> : null}
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{option.label}</span>
                        {option.hint ? (
                          <span className="truncate text-xs text-muted-foreground">
                            {option.hint}
                          </span>
                        ) : null}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
        {value.length > 0 ? (
          <div className="border-t p-2">
            <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange([])}>
              Clear: all {noun.many}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
