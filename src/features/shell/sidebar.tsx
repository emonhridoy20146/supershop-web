"use client";

import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { lazy, Suspense, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/misc";
import { Tooltip } from "@/components/ui/tooltip";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { isActive, isVisible, NAVIGATION } from "./navigation";

// The working search loads on first use (05 §11); until then a box-shaped button stands in.
const SidebarSearch = lazy(async () => ({
  default: (await import("./sidebar-search")).SidebarSearch,
}));

/**
 * Full sidebar from 1024 px (collapsible to a rail), icon rail from 768 px (05 §5).
 * `collapsed` applies from lg; md always shows the rail.
 */
export function Sidebar({
  collapsed,
  onToggle,
  onSearchEverything,
}: {
  collapsed: boolean;
  onToggle: () => void;
  /** Opens the Ctrl+K search with what was typed: records as well as screens. */
  onSearchEverything: (query: string) => void;
}) {
  const pathname = usePathname();
  const { canAny } = useSession();
  const wide = !collapsed;
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  // Alt+M: the menu search (05 §6a). The narrow rail has no room for it: full search instead.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.key.toLowerCase() !== "m")
        return;
      event.preventDefault();
      if (wide && window.matchMedia?.("(min-width: 1024px)").matches === true) setSearchOpen(true);
      else onSearchEverything("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSearchEverything, wide]);

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex",
        wide ? "md:w-16 lg:w-64" : "w-16",
      )}
      aria-label="Sidebar"
    >
      <div className="flex h-14 items-center gap-2 border-b border-sidebar-border px-3">
        {/* The brand logo; globals.css shows the cart alone while the bar is a narrow rail. */}
        <span role="img" aria-label="Howlader Supershop" className="brand-logo brand-rail">
          <i />
        </span>
      </div>
      <div
        className={cn(
          "border-b border-sidebar-border p-2",
          wide ? "hidden lg:block" : "hidden",
          // While it shows results, the search takes the menu's place and scrolls like it.
          searching && "min-h-0 flex-1 overflow-y-auto",
        )}
      >
        {searchOpen ? (
          <Suspense fallback={<div className="h-9" />}>
            <SidebarSearch onSearchEverything={onSearchEverything} onSearching={setSearching} />
          </Suspense>
        ) : (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-keyshortcuts="Alt+M"
            className="flex h-9 w-full items-center gap-2 rounded-md border border-sidebar-border bg-background px-2.5 text-sm text-muted-foreground hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Search className="size-4" aria-hidden />
            <span className="flex-1 text-left">Find a screen</span>
            <Kbd>Alt M</Kbd>
          </button>
        )}
      </div>
      <div className={cn("border-b border-sidebar-border p-2", wide ? "lg:hidden" : "")}>
        <Tooltip content="Search (Ctrl K)">
          <Button
            variant="ghost"
            size="icon"
            className="w-full"
            onClick={() => onSearchEverything("")}
            aria-label="Search screens and records"
          >
            <Search aria-hidden />
          </Button>
        </Tooltip>
      </div>
      <nav
        aria-label="Main navigation"
        hidden={searching}
        className="flex flex-1 flex-col gap-4 overflow-y-auto p-2"
      >
        {NAVIGATION.map((section) => {
          const items = section.items.filter((item) => isVisible(item, canAny));
          if (items.length === 0) return null;
          return (
            <div key={section.label ?? "main"} className="flex flex-col gap-1">
              {section.label ? (
                <p
                  className={cn(
                    "px-2 pb-1 text-xs font-medium text-muted-foreground",
                    wide ? "hidden lg:block" : "hidden",
                  )}
                >
                  {section.label}
                </p>
              ) : null}
              {items.map((item) => {
                const active = isActive(pathname, item.href);
                const link = (
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-150 hover:bg-sidebar-accent",
                      active && "bg-sidebar-accent text-primary",
                    )}
                  >
                    <item.icon className="size-5 shrink-0" aria-hidden />
                    <span className={cn("truncate", wide ? "sr-only lg:not-sr-only" : "sr-only")}>
                      {item.label}
                    </span>
                  </Link>
                );
                return wide ? (
                  <div key={item.href} className="contents">
                    <span className="lg:hidden">
                      <Tooltip content={item.label}>{link}</Tooltip>
                    </span>
                    <span className="hidden lg:contents">{link}</span>
                  </div>
                ) : (
                  <Tooltip key={item.href} content={item.label}>
                    {link}
                  </Tooltip>
                );
              })}
            </div>
          );
        })}
      </nav>
      <div className="hidden border-t border-sidebar-border p-2 lg:block">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
          {collapsed ? null : <span>Collapse</span>}
        </Button>
      </div>
    </aside>
  );
}
