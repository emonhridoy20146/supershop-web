"use client";

import { Search } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { useSidebarCollapsed } from "@/lib/preferences";
import { BranchSwitcher } from "./branch-switcher";
import { CommandPalette } from "./command-palette";
import { GlobalSearchResults } from "./global-search";
import { MobileNav } from "./mobile-nav";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Sidebar } from "./sidebar";
import { UserMenu } from "./user-menu";
import { NotificationBell } from "@/features/notifications/notifications";
import { ViewAsBanner } from "@/features/platform/view-as";

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * The back-office frame (05 §5, §6): sidebar ≥ 1024 px, rail 768–1023 px, bottom bar on phones;
 * top bar with branch switcher, search, notifications and the user menu.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { collapsed, toggle } = useSidebarCollapsed();
  const { can } = useSession();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [query, setQuery] = useState("");

  const openPalette = useCallback(() => {
    setQuery("");
    setPaletteOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openPalette();
      } else if (event.key === "?" && !isTyping(event.target) && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPalette]);

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30" data-print="hide">
          <ViewAsBanner />
          <header className="flex h-14 items-center gap-2 border-b bg-background/95 px-2 backdrop-blur md:px-4">
            <div className="min-w-0 flex-1">
              <BranchSwitcher />
            </div>
            <Button
              variant="outline"
              className="hidden w-64 justify-start text-muted-foreground lg:flex"
              onClick={openPalette}
            >
              <Search aria-hidden />
              <span className="flex-1 text-left">Search…</span>
              <Kbd>Ctrl K</Kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={openPalette}
              aria-label="Search and commands"
            >
              <Search aria-hidden />
            </Button>
            {can("notification.view") ? <NotificationBell /> : null}
            <UserMenu onShowShortcuts={() => setShortcutsOpen(true)} />
          </header>
        </div>
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-content flex-1 px-4 pb-24 pt-4 outline-none md:pb-8 lg:px-6 lg:pt-6"
        >
          {children}
        </main>
      </div>
      <MobileNav />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        query={query}
        onQueryChange={setQuery}
        search={<GlobalSearchResults query={query} onNavigate={() => setPaletteOpen(false)} />}
      />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
