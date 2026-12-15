"use client";

import {
  ArrowLeftRight,
  Barcode,
  Boxes,
  Camera,
  ClipboardCheck,
  Flame,
  LayoutGrid,
  MapPin,
  PackageOpen,
  Scale,
  SlidersHorizontal,
  Tags,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const TABS: readonly (SectionTab & { anyOf: readonly string[] })[] = [
  {
    href: "/inventory",
    group: "Stock",
    label: "Stock",
    icon: Boxes,
    anyOf: ["stock.view"],
    match: (pathname) => pathname === "/inventory" || pathname.startsWith("/inventory/stock"),
  },
  {
    href: "/inventory/transfers",
    group: "Stock",
    label: "Transfers",
    icon: ArrowLeftRight,
    anyOf: ["transfer.view"],
  },
  {
    href: "/inventory/adjustments",
    group: "Stock",
    label: "Adjustments",
    icon: SlidersHorizontal,
    anyOf: ["stock.view"],
  },
  {
    href: "/inventory/counts",
    group: "Stock",
    label: "Stock counts",
    icon: ClipboardCheck,
    anyOf: ["stock.view"],
  },
  {
    href: "/inventory/destructions",
    group: "Stock",
    label: "Destructions",
    icon: Flame,
    anyOf: ["stock.view"],
  },
  {
    href: "/inventory/repacks",
    group: "Stock",
    label: "Repacking",
    icon: PackageOpen,
    anyOf: ["stock.view"],
  },
  {
    href: "/inventory/serials",
    group: "Stock",
    label: "Serials",
    icon: Barcode,
    anyOf: ["serial.view"],
  },
  {
    href: "/inventory/planogram",
    group: "Shelves",
    label: "Planogram",
    icon: LayoutGrid,
    anyOf: ["product.view"],
  },
  {
    href: "/inventory/shelf-labels",
    group: "Shelves",
    label: "Shelf labels",
    icon: Tags,
    anyOf: ["esl.manage"],
  },
  {
    href: "/inventory/label-scales",
    group: "Shelves",
    label: "Label scales",
    icon: Scale,
    anyOf: ["label_scale.manage", "label_scale.sync"],
  },
  {
    href: "/inventory/shelf-cameras",
    group: "Shelves",
    label: "Shelf cameras",
    icon: Camera,
    anyOf: ["shelf_camera.view"],
  },
  {
    href: "/inventory/locations",
    group: "Set-up",
    label: "Locations",
    icon: MapPin,
    anyOf: ["stock.view"],
  },
];

export function InventoryNav() {
  const { permissions } = useSession();
  const tabs = TABS.filter((tab) => tab.anyOf.some((permission) => permissions.has(permission)));
  return <SectionTabs label="Inventory" tabs={tabs} />;
}
