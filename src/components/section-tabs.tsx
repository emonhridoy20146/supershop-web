"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export interface SectionTab {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
  /** Other path prefixes that belong to this tab (its detail and "new" pages). */
  readonly match?: (pathname: string) => boolean;
}

/** Secondary navigation of a module: a scrolling tab row, never hidden (05 §1.6). */
export function SectionTabs({ label, tabs }: { label: string; tabs: readonly SectionTab[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="-mx-4 mb-6 overflow-x-auto border-b px-4 lg:-mx-6 lg:px-6">
      <ul className="flex gap-1">
        {tabs.map((tab) => {
          const active = tab.match
            ? tab.match(pathname)
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground",
                  active && "border-primary text-foreground",
                )}
              >
                <tab.icon className="size-4" aria-hidden />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
