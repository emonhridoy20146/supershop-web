"use client";

import Link from "next/link";
import { useSession } from "@/features/auth/session";
import { isVisible, SETTINGS_NAV } from "@/features/shell/navigation";
import { SETTINGS_DESCRIPTIONS } from "./settings-descriptions";

/** The settings home: every settings screen the user may open, with what it is for. */
export function SettingsIndex() {
  const { canAny } = useSession();
  const items = SETTINGS_NAV.filter((item) => isVisible(item, canAny));
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="group flex items-start gap-3 rounded-lg border bg-card p-4 transition-colors duration-150 hover:border-primary/40 hover:bg-muted/50"
        >
          <span className="grid size-10 shrink-0 place-content-center rounded-md bg-primary/10 text-primary">
            <item.icon className="size-5" aria-hidden />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">{item.label}</span>
            <span className="text-sm text-muted-foreground">
              {SETTINGS_DESCRIPTIONS[item.href]}
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
}
