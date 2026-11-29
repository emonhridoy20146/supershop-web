"use client";

import { PanelLeftClose, PanelLeftOpen, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { isActive, isVisible, NAVIGATION } from "./navigation";

/**
 * Full sidebar from 1024 px (collapsible to a rail), icon rail from 768 px (05 §5).
 * `collapsed` applies from lg; md always shows the rail.
 */
export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const pathname = usePathname();
  const { canAny, me } = useSession();
  const wide = !collapsed;

  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex",
        wide ? "md:w-16 lg:w-64" : "w-16",
      )}
      aria-label="Sidebar"
    >
      <div className="flex h-14 items-center gap-2 border-b border-sidebar-border px-3">
        <span className="grid size-9 shrink-0 place-content-center rounded-lg bg-primary text-primary-foreground">
          <Store className="size-5" aria-hidden />
        </span>
        <span className={cn("truncate font-semibold", wide ? "hidden lg:inline" : "hidden")}>
          {me.business.name}
        </span>
      </div>
      <nav aria-label="Main navigation" className="flex flex-1 flex-col gap-4 overflow-y-auto p-2">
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
