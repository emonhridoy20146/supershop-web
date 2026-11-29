import type { Permission } from "@supershop/shared";
import {
  Building2,
  LayoutDashboard,
  MonitorSmartphone,
  ScrollText,
  Settings,
  ShieldCheck,
  Store,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

/**
 * Navigation of the back office. Only screens that exist are listed; each module adds its entry
 * when its screens ship. `anyOf` hides an entry from people who could not use it (the API still
 * enforces every permission).
 */
export interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly anyOf?: readonly Permission[];
  /** Shown in the phone bottom bar (at most four; the rest go under "More"). */
  readonly primary?: boolean;
  readonly keywords?: readonly string[];
}

export interface NavSection {
  readonly label: string | null;
  readonly items: readonly NavItem[];
}

export const SETTINGS_NAV: readonly NavItem[] = [
  {
    href: "/settings/business",
    label: "Business profile",
    icon: Building2,
    anyOf: ["business.view"],
    keywords: ["bin", "tin", "vat", "logo"],
  },
  {
    href: "/settings/branches",
    label: "Branches",
    icon: Store,
    anyOf: ["branch.view"],
    keywords: ["shops", "outlets", "number series"],
  },
  {
    href: "/settings/terminals",
    label: "Terminals",
    icon: MonitorSmartphone,
    anyOf: ["terminal.view"],
    keywords: ["counters", "pos", "tills"],
  },
  {
    href: "/settings/users",
    label: "Users",
    icon: Users,
    anyOf: ["user.view"],
    keywords: ["staff", "people", "accounts"],
  },
  {
    href: "/settings/roles",
    label: "Roles and permissions",
    icon: ShieldCheck,
    anyOf: ["role.view"],
    keywords: ["access", "matrix"],
  },
  {
    href: "/settings/audit",
    label: "Audit log",
    icon: ScrollText,
    anyOf: ["audit.view"],
    keywords: ["history", "changes", "activity"],
  },
];

const settingsPermissions = SETTINGS_NAV.flatMap((item) => item.anyOf ?? []);

export const NAVIGATION: readonly NavSection[] = [
  {
    label: null,
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        primary: true,
        keywords: ["home", "overview"],
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        href: "/settings",
        label: "Settings",
        icon: Settings,
        anyOf: settingsPermissions,
        primary: true,
      },
    ],
  },
  {
    label: "You",
    items: [
      {
        href: "/account",
        label: "My account",
        icon: UserRound,
        primary: true,
        keywords: ["password", "pin", "sessions", "profile"],
      },
    ],
  },
];

export function isVisible(
  item: NavItem,
  canAny: (...permissions: Permission[]) => boolean,
): boolean {
  return !item.anyOf || item.anyOf.length === 0 || canAny(...item.anyOf);
}

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
