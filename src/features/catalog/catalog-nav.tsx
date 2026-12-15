"use client";

import type { Permission } from "@supershop/shared";
import {
  BadgePercent,
  FileSpreadsheet,
  FolderTree,
  History,
  Gavel,
  Layers,
  ListOrdered,
  Package,
  Printer,
  Ruler,
  Tag,
} from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const MASTER_PATHS = [
  "/products/categories",
  "/products/brands",
  "/products/units",
  "/products/price-groups",
  "/products/price-rules",
  "/products/price-list",
  "/products/price-changes",
  "/products/markdowns",
  "/products/import",
  "/products/labels",
];

const TABS: readonly (SectionTab & { anyOf?: readonly Permission[] })[] = [
  {
    href: "/products",
    group: "Products",
    label: "Products",
    icon: Package,
    match: (pathname) =>
      pathname === "/products" ||
      (pathname.startsWith("/products/") &&
        !MASTER_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))),
  },
  {
    href: "/products/price-list",
    group: "Prices",
    label: "Price list",
    icon: ListOrdered,
    anyOf: ["product.view"],
  },
  {
    href: "/products/price-changes",
    group: "Prices",
    label: "Price changes",
    icon: History,
    anyOf: ["product.view"],
  },
  {
    href: "/products/markdowns",
    group: "Prices",
    label: "Near-expiry markdowns",
    icon: BadgePercent,
    anyOf: ["product.view"],
  },
  {
    href: "/products/labels",
    group: "Products",
    label: "Labels",
    icon: Printer,
    anyOf: ["label.print"],
  },
  {
    href: "/products/price-groups",
    group: "Prices",
    label: "Price groups",
    icon: Layers,
    anyOf: ["product.view"],
  },
  {
    href: "/products/price-rules",
    group: "Prices",
    label: "Price rules",
    icon: Gavel,
    anyOf: ["product.view", "promotion.view"],
  },
  {
    href: "/products/import",
    group: "Products",
    label: "Import and export",
    icon: FileSpreadsheet,
    anyOf: ["product.import", "stock.import", "product.export"],
  },
  { href: "/products/categories", group: "Set-up", label: "Categories", icon: FolderTree },
  { href: "/products/brands", group: "Set-up", label: "Brands", icon: Tag },
  { href: "/products/units", group: "Set-up", label: "Units", icon: Ruler },
];

export function CatalogNav() {
  const { can } = useSession();
  const tabs = TABS.filter((tab) => !tab.anyOf || tab.anyOf.some((permission) => can(permission)));
  return <SectionTabs label="Catalog" tabs={tabs} />;
}
