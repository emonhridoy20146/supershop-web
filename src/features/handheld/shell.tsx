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
  PackageCheck,
  Sprout,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useLogout } from "@/features/auth/api";
import { useSession } from "@/features/auth/session";
import { cn } from "@/lib/cn";
import { BranchLockProvider } from "./branch-lock";
import { HandheldBranch } from "./branch-switcher";
import { tasksFor } from "./tasks";

const ICONS: Readonly<Record<string, typeof House>> = {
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
  const nav = [
    { href: "/m/home", label: "Home", icon: House },
    ...tasksFor(can).map((task) => ({
      href: task.href,
      label: task.label,
      icon: ICONS[task.href] ?? House,
    })),
  ];
  return (
    <BranchLockProvider>
      <div className="flex min-h-dvh flex-col bg-muted/30">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background px-4 py-2">
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="truncate text-lg font-semibold">{title}</h1>
            <HandheldBranch />
          </div>
          <span className="hidden text-sm text-muted-foreground sm:inline">{me.user.name}</span>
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
            {nav.map((item) => {
              const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href} className="flex-1">
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs focus-visible:outline-2 focus-visible:outline-ring",
                      current ? "font-medium text-primary" : "text-muted-foreground",
                    )}
                  >
                    <item.icon className="size-5" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li className="flex-1">
              <Link
                href="/dashboard"
                className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                <LayoutDashboard className="size-5" aria-hidden />
                Back office
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </BranchLockProvider>
  );
}
