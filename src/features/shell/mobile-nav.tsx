"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { isActive, isVisible, NAVIGATION, SETTINGS_NAV } from "./navigation";

/** Phone navigation: bottom tab bar with the main items and a "More" sheet (05 §5). */
export function MobileNav() {
  const pathname = usePathname();
  const { canAny } = useSession();
  const [open, setOpen] = useState(false);
  const items = NAVIGATION.flatMap((section) => section.items).filter((item) =>
    isVisible(item, canAny),
  );
  const primary = items.filter((item) => item.primary).slice(0, 4);
  const settings = SETTINGS_NAV.filter((item) => isVisible(item, canAny));

  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {primary.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground",
              active && "text-primary",
            )}
          >
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </Link>
        );
      })}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className="flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground">
          <Menu className="size-5" aria-hidden />
          More
        </SheetTrigger>
        <SheetContent side="bottom">
          <SheetTitle className="text-base font-semibold">All screens</SheetTitle>
          <SheetDescription className="sr-only">Every screen you have access to</SheetDescription>
          <div className="grid grid-cols-1 gap-1">
            {[...items, ...settings].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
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
        </SheetContent>
      </Sheet>
    </nav>
  );
}
