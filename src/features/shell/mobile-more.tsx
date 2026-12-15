"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { filterNavigation } from "./nav-filter";
import { isActive, isVisible, NAVIGATION, SETTINGS_NAV } from "./navigation";

/**
 * The phone's "More" sheet body: every screen the user may open, with "Find a screen" and a
 * hand-off to the full search (design pass, D-277). Loaded when the sheet first opens (05 §11).
 */
export function MobileMoreScreens({
  onNavigate,
  onSearchEverything,
}: {
  onNavigate: () => void;
  onSearchEverything: (query: string) => void;
}) {
  const pathname = usePathname();
  const { canAny } = useSession();
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const shown = filterNavigation(
    [...NAVIGATION, { label: "Settings", items: SETTINGS_NAV }].map((section) => ({
      ...section,
      items: section.items.filter((item) => isVisible(item, canAny)),
    })),
    query,
  ).flatMap((section) => section.items);
  return (
    <>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a screen"
          aria-label="Find a screen"
          autoComplete="off"
          className="h-11 w-full rounded-md border bg-background pr-3 pl-9 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
        />
      </div>
      {typed ? (
        <Button
          variant="outline"
          className="justify-start"
          onClick={() => {
            onNavigate();
            onSearchEverything(typed);
          }}
        >
          <Search aria-hidden />
          <span className="truncate">Search everything for “{typed}”</span>
        </Button>
      ) : null}
      {typed && shown.length === 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          No screen is called “{typed}”.
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-1">
        {shown.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex min-h-12 items-center gap-3 rounded-md px-3 text-sm font-medium hover:bg-accent",
              isActive(pathname, item.href) && "text-primary",
            )}
          >
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </Link>
        ))}
      </div>
    </>
  );
}
