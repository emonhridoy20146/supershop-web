"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/features/auth/session";
import { isActive, isVisible, SETTINGS_NAV } from "@/features/shell/navigation";
import { cn } from "@/lib/cn";

/** Secondary navigation of the settings area: a scrolling tab row, never hidden (05 §1.6). */
export function SettingsNav() {
  const pathname = usePathname();
  const { canAny } = useSession();
  const items = SETTINGS_NAV.filter((item) => isVisible(item, canAny));
  if (pathname === "/settings") return null;
  return (
    <nav
      aria-label="Settings"
      className="-mx-4 mb-6 overflow-x-auto border-b px-4 lg:-mx-6 lg:px-6"
    >
      <ul className="flex gap-1">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground",
                  active && "border-primary text-foreground",
                )}
              >
                <item.icon className="size-4" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
