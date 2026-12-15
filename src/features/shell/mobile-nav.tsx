"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { lazy, Suspense, useState } from "react";
import { Skeleton } from "@/components/ui/misc";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { isActive, isVisible, NAVIGATION } from "./navigation";

// The sheet's screen list and search load when it first opens (05 §11).
const MobileMoreScreens = lazy(async () => ({
  default: (await import("./mobile-more")).MobileMoreScreens,
}));

/** Phone navigation: bottom tab bar with the main items and a "More" sheet (05 §5). */
export function MobileNav({
  onSearchEverything,
}: {
  /** Opens the full search (screens and records) with what was typed. */
  onSearchEverything: (query: string) => void;
}) {
  const pathname = usePathname();
  const { canAny } = useSession();
  const [open, setOpen] = useState(false);
  const primary = NAVIGATION.flatMap((section) => section.items)
    .filter((item) => item.primary && isVisible(item, canAny))
    .slice(0, 4);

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
          <Suspense fallback={<Skeleton className="h-11 w-full" />}>
            <MobileMoreScreens
              onNavigate={() => setOpen(false)}
              onSearchEverything={onSearchEverything}
            />
          </Suspense>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
