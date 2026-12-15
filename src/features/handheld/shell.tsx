"use client";

import {
  ArrowDownToLine,
  Bike,
  BriefcaseBusiness,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  House,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  Sprout,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { splitTabs } from "@/components/section-tabs-model";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useLogout } from "@/features/auth/api";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { BranchLockProvider } from "./branch-lock";
import { HandheldBranch } from "./branch-switcher";
import { tasksFor } from "./tasks";

/** The icon of each handheld task (bar, home tiles). */
export const TASK_ICONS: Readonly<Record<string, typeof House>> = {
  "/m/me": CircleUserRound,
  "/m/delivery": Bike,
  "/m/field-sales": BriefcaseBusiness,
  "/m/putaway": ArrowDownToLine,
  "/m/pick": ClipboardList,
  "/m/receive": PackageCheck,
  "/m/count": ClipboardCheck,
  "/m/farm": Sprout,
};

/** Registers the staff service worker for `/m/` (installable, last screens readable offline). */
function useStaffServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw-staff.js", { scope: "/m/" }).catch(() => {
      // Not installable in this browser; the screens still work online.
    });
  }, []);
}

/** The handheld frame (05 §6): a title bar, one task per screen, a bottom bar with big targets. */
export function HandheldShell({ title, children }: { title: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me, can } = useSession();
  const logout = useLogout();
  useStaffServiceWorker();
  const tasks = tasksFor(can).map((task) => ({
    href: task.href,
    label: task.label,
    icon: TASK_ICONS[task.href] ?? House,
  }));
  const isCurrent = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // Home and at most four tasks fit a phone; past that, three and "More" (design pass S1). The
  // task you are in is always in the bar.
  const { shown, more } = splitTabs(
    tasks,
    tasks.findIndex((task) => isCurrent(task.href)),
    4,
  );
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <BranchLockProvider>
      <div className="flex min-h-dvh flex-col bg-muted/30">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background px-4 py-2">
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="truncate text-lg font-semibold">{title}</h1>
            <HandheldBranch />
          </div>
          <span className="hidden text-sm text-muted-foreground sm:inline">{me.user.name}</span>
          <Button variant="ghost" size="icon" asChild>
            <Link href="/dashboard" aria-label="Back office">
              <LayoutDashboard aria-hidden />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Sign out"
            disabled={logout.isPending}
            onClick={() =>
              logout.mutate(undefined, { onSettled: () => router.replace("/login?next=/m/home") })
            }
          >
            <LogOut aria-hidden />
          </Button>
        </header>
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-4 pb-24">
          {children}
        </main>
        <nav
          aria-label="Handheld"
          className="fixed inset-x-0 bottom-0 z-10 border-t bg-background pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="mx-auto flex max-w-xl">
            {[{ href: "/m/home", label: "Home", icon: House }, ...shown].map((item) => {
              const current = isCurrent(item.href);
              return (
                <li key={item.href} className="min-w-0 flex-1">
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-center text-xs leading-tight focus-visible:outline-2 focus-visible:outline-ring",
                      current ? "font-medium text-primary" : "text-muted-foreground",
                    )}
                  >
                    <item.icon className="size-5 shrink-0" aria-hidden />
                    <span className="line-clamp-2">{item.label}</span>
                  </Link>
                </li>
              );
            })}
            {more.length > 0 ? (
              <li className="min-w-0 flex-1">
                <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
                  <SheetTrigger className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
                    <Menu className="size-5" aria-hidden />
                    More
                  </SheetTrigger>
                  <SheetContent side="bottom" className="mx-auto max-w-xl">
                    <SheetTitle className="text-lg font-semibold">Other tasks</SheetTitle>
                    <ul className="flex flex-col gap-2">
                      {more.map((item) => (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setMoreOpen(false)}
                            className="flex min-h-14 items-center gap-3 rounded-lg border bg-background px-4 text-base hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            <item.icon className="size-5 text-muted-foreground" aria-hidden />
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </SheetContent>
                </Sheet>
              </li>
            ) : null}
          </ul>
        </nav>
      </div>
    </BranchLockProvider>
  );
}
