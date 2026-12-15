"use client";

import { DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";

/** A record's tabs past the row (05 §6b): choosing one opens it. Loaded on first open. */
export function DocumentTabsMore({
  tabs,
  onPick,
}: {
  tabs: readonly { value: string; label: string }[];
  onPick: (value: string) => void;
}) {
  return (
    <DropdownMenuContent align="end" className="max-h-[70dvh] w-56 overflow-y-auto">
      {tabs.map((tab) => (
        <DropdownMenuItem key={tab.value} onSelect={() => onPick(tab.value)}>
          {tab.label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  );
}
