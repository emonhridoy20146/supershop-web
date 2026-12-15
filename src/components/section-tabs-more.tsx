"use client";

import Link from "next/link";
import { Fragment } from "react";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import type { SectionTab } from "./section-tabs";

/** The tabs under "More", under their headings (05 §6b). Loaded when "More" first opens. */
export function MoreTabsMenu({ tabs }: { tabs: readonly SectionTab[] }) {
  // Each heading where its first tab comes in the module's order.
  const groups: { name: string | undefined; tabs: SectionTab[] }[] = [];
  for (const tab of tabs) {
    const group = groups.find((entry) => entry.name === tab.group);
    if (group) group.tabs.push(tab);
    else groups.push({ name: tab.group, tabs: [tab] });
  }
  return (
    <DropdownMenuContent align="end" className="max-h-[70dvh] w-64 overflow-y-auto">
      {groups.map((group, index) => (
        <Fragment key={`${group.name ?? ""}-${index}`}>
          {index > 0 ? <DropdownMenuSeparator /> : null}
          {group.name ? <DropdownMenuLabel>{group.name}</DropdownMenuLabel> : null}
          {group.tabs.map((tab) => (
            <DropdownMenuItem key={tab.href} asChild>
              <Link href={tab.href}>
                <tab.icon aria-hidden />
                {tab.label}
              </Link>
            </DropdownMenuItem>
          ))}
        </Fragment>
      ))}
    </DropdownMenuContent>
  );
}
