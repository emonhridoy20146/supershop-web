"use client";

import { usePathname } from "next/navigation";
import { SectionTabs } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";
import { isVisible, SETTINGS_NAV } from "@/features/shell/navigation";
import { settingsGroupOf } from "./settings-groups";

/**
 * A settings page's navigation (05 §6b, D-277): the other settings of its own group as tabs.
 * The settings home lists every group.
 */
export function SettingsNav() {
  const pathname = usePathname();
  const { canAny } = useSession();
  if (pathname === "/settings") return null;
  const group = settingsGroupOf(pathname);
  // The deepest settings path the page is under is its tab ("Do-not-call list", not "SMS").
  const activeHref =
    group?.hrefs
      .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
      .sort((a, b) => b.length - a.length)[0] ?? null;
  const tabs = SETTINGS_NAV.filter(
    (item) => isVisible(item, canAny) && (group?.hrefs.includes(item.href) ?? false),
  ).map((item) => ({ ...item, match: () => item.href === activeHref }));
  // Each settings page's breadcrumb already leads back to all settings.
  return tabs.length > 1 ? <SectionTabs label={group?.name ?? "Settings"} tabs={tabs} /> : null;
}
