"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { lazy, Suspense, useState } from "react";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/cn";
import { splitTabs } from "./section-tabs-model";

// "More" lists its tabs only once opened (05 §11).
const MoreTabsMenu = lazy(async () => ({
  default: (await import("./section-tabs-more")).MoreTabsMenu,
}));

export interface SectionTab {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
  /** Other path prefixes that belong to this tab (its detail and "new" pages). */
  readonly match?: (pathname: string) => boolean;
  /** Heading the tab sits under in "More" (05 §6b), e.g. "Paying" or "Set-up". */
  readonly group?: string;
}

/** How many tabs a row holds at each width (05 §6b): phones, tablets and small laptops, desktops. */
const ROWS = [
  { visible: 3, className: "flex sm:hidden" },
  { visible: 4, className: "hidden sm:flex xl:hidden" },
  { visible: 6, className: "hidden xl:flex" },
] as const;

export const TAB =
  "-mb-px flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

/**
 * Secondary navigation of a module (05 §6b, D-277): the first tabs in a row, the rest under
 * "More", the current tab always in the row. Never a row that hides tabs off-screen.
 */
export function SectionTabs({ label, tabs }: { label: string; tabs: readonly SectionTab[] }) {
  const pathname = usePathname();
  const isActive = (tab: SectionTab) =>
    tab.match ? tab.match(pathname) : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
  const activeIndex = tabs.findIndex(isActive);
  return (
    <nav aria-label={label} className="-mx-4 mb-6 border-b px-4 lg:-mx-6 lg:px-6">
      {ROWS.map((row) => {
        const { shown, more } = splitTabs(tabs, activeIndex, row.visible);
        return (
          <ul key={row.visible} className={cn("gap-1", row.className)}>
            {shown.map((tab) => {
              const active = isActive(tab);
              return (
                <li key={tab.href} className="min-w-0">
                  <Link
                    href={tab.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(TAB, active && "border-primary text-foreground")}
                  >
                    {/* Phones show the words only, so three tabs fit without cutting them short. */}
                    <tab.icon className="hidden size-4 shrink-0 sm:block" aria-hidden />
                    <span className="truncate">{tab.label}</span>
                  </Link>
                </li>
              );
            })}
            {more.length > 0 ? (
              <li>
                <MoreTabs label={label} tabs={more} />
              </li>
            ) : null}
          </ul>
        );
      })}
    </nav>
  );
}

function MoreTabs({ label, tabs }: { label: string; tabs: readonly SectionTab[] }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger className={TAB} aria-label={`More ${label.toLowerCase()} screens`}>
        More
        <ChevronDown className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      {open ? (
        <Suspense fallback={null}>
          <MoreTabsMenu tabs={tabs} />
        </Suspense>
      ) : null}
    </DropdownMenu>
  );
}
