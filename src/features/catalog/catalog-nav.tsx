"use client";

import { FolderTree, Package, Ruler, Tag } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";

const MASTER_PATHS = ["/products/categories", "/products/brands", "/products/units"];

const TABS: readonly SectionTab[] = [
  {
    href: "/products",
    label: "Products",
    icon: Package,
    match: (pathname) =>
      pathname === "/products" ||
      (pathname.startsWith("/products/") &&
        !MASTER_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))),
  },
  { href: "/products/categories", label: "Categories", icon: FolderTree },
  { href: "/products/brands", label: "Brands", icon: Tag },
  { href: "/products/units", label: "Units", icon: Ruler },
];

export function CatalogNav() {
  return <SectionTabs label="Catalog" tabs={TABS} />;
}
