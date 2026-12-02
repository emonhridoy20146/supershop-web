"use client";

import {
  ArrowLeftRight,
  Barcode,
  Boxes,
  ClipboardCheck,
  Flame,
  MapPin,
  PackageOpen,
  SlidersHorizontal,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const TABS: readonly (SectionTab & { anyOf: readonly string[] })[] = [
  {
    href: "/inventory",
    label: "Stock",
    icon: Boxes,
    anyOf: ["stock.view"],
    match: (pathname) => pathname === "/inventory" || pathname.startsWith("/inventory/stock"),
  },
  {
    href: "/inventory/transfers",
    label: "Transfers",
    icon: ArrowLeftRight,
    anyOf: ["transfer.view"],
  },
  {
    href: "/inventory/adjustments",
    label: "Adjustments",
    icon: SlidersHorizontal,
    anyOf: ["stock.view"],
  },
  { href: "/inventory/counts", label: "Stock counts", icon: ClipboardCheck, anyOf: ["stock.view"] },
  { href: "/inventory/repacks", label: "Repacking", icon: PackageOpen, anyOf: ["stock.view"] },
  { href: "/inventory/destructions", label: "Destructions", icon: Flame, anyOf: ["stock.view"] },
  { href: "/inventory/serials", label: "Serials", icon: Barcode, anyOf: ["serial.view"] },
  { href: "/inventory/locations", label: "Locations", icon: MapPin, anyOf: ["stock.view"] },
];

export function InventoryNav() {
  const { permissions } = useSession();
  const tabs = TABS.filter((tab) => tab.anyOf.some((permission) => permissions.has(permission)));
  return <SectionTabs label="Inventory" tabs={tabs} />;
}
