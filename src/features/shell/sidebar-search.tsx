"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { filterNavigation } from "./nav-filter";
import { isActive, isVisible, NAVIGATION } from "./navigation";
import { NAV_KEYWORDS } from "./navigation-keywords";

/**
 * The sidebar's "Find a screen" once it is used (design pass, D-277): the box, and while it
 * holds text, the matching screens in place of the menu. Loaded on first use, so no page pays
 * for it up front (05 §11). Enter opens the first match; ↓ moves into the list; Esc clears.
 */
export function SidebarSearch({
  onSearchEverything,
  onSearching,
}: {
  onSearchEverything: (query: string) => void;
  /** True while the box holds text: the sidebar hides its menu and shows these results. */
  onSearching: (searching: boolean) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { canAny } = useSession();
  const [query, setQuery] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const change = (next: string) => {
    setQuery(next);
    onSearching(next.trim() !== "");
  };
  const visible = NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter((item) => isVisible(item, canAny)),
  }));
  const found = filterNavigation(visible, query, (href) => NAV_KEYWORDS[href] ?? []).flatMap(
    (section) => section.items,
  );
  const typed = query.trim();
  return (
    <>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          // Opened by a click or Alt+M on the placeholder: the cursor goes straight in.
          autoFocus
          value={query}
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => {
            const first = found[0];
            if (event.key === "Enter" && typed && first) {
              event.preventDefault();
              router.push(first.href);
              change("");
            } else if (event.key === "Escape") {
              change("");
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              list.current?.querySelector<HTMLAnchorElement>("a")?.focus();
            }
          }}
          placeholder="Find a screen"
          aria-label="Find a screen in the menu"
          aria-controls="sidebar-results"
          aria-keyshortcuts="Alt+M"
          autoComplete="off"
          className="h-9 w-full rounded-md border border-sidebar-border bg-background pr-9 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
        />
        {query ? (
          <button
            type="button"
            onClick={() => change("")}
            aria-label="Clear the menu search"
            className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-content-center rounded text-muted-foreground hover:bg-sidebar-accent"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
      {typed ? (
        <div className="mt-2 flex flex-col gap-1">
          {found.length === 0 ? (
            <p className="px-2 text-sm text-muted-foreground" role="status">
              No screen is called “{typed}”.
            </p>
          ) : (
            <ul
              id="sidebar-results"
              ref={list}
              aria-label="Screens found"
              className="flex flex-col gap-1"
            >
              {found.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => change("")}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring",
                      isActive(pathname, item.href) && "bg-sidebar-accent text-primary",
                    )}
                  >
                    <item.icon className="size-5 shrink-0" aria-hidden />
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Button
            variant="outline"
            size="sm"
            className="justify-start"
            onClick={() => {
              onSearchEverything(typed);
              change("");
            }}
          >
            <Search aria-hidden />
            <span className="truncate">Search everything for “{typed}”</span>
          </Button>
        </div>
      ) : null}
    </>
  );
}
