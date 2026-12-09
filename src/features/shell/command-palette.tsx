"use client";

import { LogOut, Monitor, Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLogout } from "@/features/auth/api";
import { useSession } from "@/features/auth/session";
import { useTheme } from "@/lib/preferences";
import { isVisible, NAVIGATION, SETTINGS_NAV } from "./navigation";
import { NAV_KEYWORDS } from "./navigation-keywords";

/**
 * Ctrl/⌘ K: jump to any screen the user may open, run common actions, and (with `search`)
 * find records across modules (05 §6, §6a).
 */
export function CommandPalette({
  open,
  onOpenChange,
  query,
  onQueryChange,
  search,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQueryChange: (query: string) => void;
  search?: ReactNode;
}) {
  const router = useRouter();
  const { canAny } = useSession();
  const logout = useLogout();
  const { setPreference } = useTheme();
  const screens = [...NAVIGATION.flatMap((section) => section.items), ...SETTINGS_NAV].filter(
    (item) => isVisible(item, canAny),
  );

  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent hideClose className="gap-0 overflow-hidden p-0 sm:max-w-xl sm:p-0">
        <DialogTitle className="sr-only">Search and commands</DialogTitle>
        <DialogDescription className="sr-only">
          Type to find a screen, a record or an action
        </DialogDescription>
        <Command shouldFilter={false} loop>
          <CommandInput
            value={query}
            onValueChange={onQueryChange}
            placeholder="Search screens, people, branches…"
          />
          <CommandList>
            <CommandEmpty>Nothing matches “{query}”.</CommandEmpty>
            {search}
            <CommandGroup heading="Go to">
              {screens
                .filter((item) => matches(query, item.label, ...(NAV_KEYWORDS[item.href] ?? [])))
                .map((item) => (
                  <CommandItem
                    key={item.href}
                    value={`go:${item.href}`}
                    onSelect={() => run(() => router.push(item.href))}
                  >
                    <item.icon aria-hidden />
                    {item.label}
                  </CommandItem>
                ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Actions">
              {[
                { label: "Light theme", icon: Sun, action: () => setPreference("light") },
                { label: "Dark theme", icon: Moon, action: () => setPreference("dark") },
                {
                  label: "Theme same as device",
                  icon: Monitor,
                  action: () => setPreference("system"),
                },
                {
                  label: "Sign out",
                  icon: LogOut,
                  action: () =>
                    logout.mutate(undefined, { onSettled: () => router.replace("/login") }),
                },
              ]
                .filter((item) => matches(query, item.label))
                .map((item) => (
                  <CommandItem
                    key={item.label}
                    value={`action:${item.label}`}
                    onSelect={() => run(item.action)}
                  >
                    <item.icon aria-hidden />
                    {item.label}
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

export function matches(query: string, ...texts: string[]): boolean {
  const needle = query.trim().toLowerCase();
  return needle === "" || texts.some((text) => text.toLowerCase().includes(needle));
}
