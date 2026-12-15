"use client";

import { Search } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { useSidebarCollapsed } from "@/lib/preferences";
import { BranchSwitcher } from "./branch-switcher";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";
import { UserMenu } from "./user-menu";
import { NotificationBell } from "@/features/notifications/notifications";
// Kept in the shell on purpose (05 §11): nearly every back-office page formats money, quantities
// and dates. Left out, the formatters are split into an extra chunk on each page, which weighs more.
import "@/lib/format";

// Code-split (05 §11): the palette, search, shortcuts and view-as banner load the first time they
// are needed, so every back-office page does not carry them.
const CommandPalette = dynamic(async () => (await import("./command-palette")).CommandPalette);
const GlobalSearchResults = dynamic(
  async () => (await import("./global-search")).GlobalSearchResults,
);
const ShortcutsDialog = dynamic(async () => (await import("./shortcuts-dialog")).ShortcutsDialog);
const ViewAsBanner = dynamic(
  async () => (await import("@/features/platform/view-as")).ViewAsBanner,
);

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
  const { can, me } = useSession();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Mounted on first use and kept, so closing still animates and reopening is instant.
  const [paletteUsed, setPaletteUsed] = useState(false);
  const [shortcutsUsed, setShortcutsUsed] = useState(false);
  const [query, setQuery] = useState("");

  const openPalette = useCallback((initial = "") => {
    setQuery(initial);
    setPaletteUsed(true);
    setPaletteOpen(true);
  }, []);
  const openShortcuts = useCallback(() => {
    setShortcutsUsed(true);
    setShortcutsOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openPalette();
      } else if (event.key === "?" && !isTyping(event.target) && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        openShortcuts();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPalette, openShortcuts]);

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <Sidebar collapsed={collapsed} onToggle={toggle} onSearchEverything={openPalette} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30" data-print="hide">
          {me.impersonation ? <ViewAsBanner /> : null}
          {/* brand-topbar (globals.css) draws the cart first on a phone, where the side bar is hidden. */}
          <header className="brand-topbar flex h-14 items-center gap-2 border-b bg-background/95 px-2 backdrop-blur md:px-4">
            <div className="min-w-0 flex-1">
              <BranchSwitcher />
            </div>
            <Button
              variant="outline"
              className="hidden w-64 justify-start text-muted-foreground lg:flex"
              onClick={() => openPalette()}
            >
              <Search aria-hidden />
              <span className="flex-1 text-left">Search…</span>
              <Kbd>Ctrl K</Kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => openPalette()}
              aria-label="Search and commands"
            >
              <Search aria-hidden />
            </Button>
            {can("notification.view") ? <NotificationBell /> : null}
            <UserMenu onShowShortcuts={openShortcuts} />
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
      <MobileNav onSearchEverything={openPalette} />
      {paletteUsed ? (
        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          query={query}
          onQueryChange={setQuery}
          search={<GlobalSearchResults query={query} onNavigate={() => setPaletteOpen(false)} />}
        />
      ) : null}
      {shortcutsUsed ? (
        <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      ) : null}
    </div>
  );
}
