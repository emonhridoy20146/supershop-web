"use client";

import {
  Cable,
  PackagePlus,
  ShieldCheck,
  CalendarClock,
  ClipboardList,
  Container,
  FileMinus2,
  FileQuestion,
  FileText,
  FileWarning,
  Percent,
  PiggyBank,
  Split,
  ListChecks,
  Tags,
  Truck,
  HandCoins,
  Landmark,
  PackageCheck,
  PackageOpen,
  PackageSearch,
  Scale,
  Sparkles,
  Sprout,
  Undo2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { PageSkeleton } from "@/components/states";
import { useSession } from "@/features/auth/session";

export const PURCHASING_TABS: readonly (SectionTab & { anyOf: readonly string[] })[] = [
  {
    href: "/purchasing/requisitions",
    label: "Requisitions",
    icon: ListChecks,
    anyOf: ["requisition.create", "requisition.approve"],
  },
  {
    href: "/purchasing/rfqs",
    label: "RFQs",
    icon: FileQuestion,
    anyOf: ["rfq.manage", "rfq.award"],
  },
  { href: "/purchasing/orders", label: "Purchase orders", icon: ClipboardList, anyOf: ["po.view"] },
  {
    href: "/purchasing/proposals",
    label: "Buyer workbench",
    icon: Sparkles,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/otb",
    label: "Open to buy",
    icon: PiggyBank,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/allocations",
    label: "Allocation plans",
    icon: Split,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/reorder",
    label: "Reorder suggestions",
    icon: PackageSearch,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/asns",
    label: "Shipping notices",
    icon: Truck,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/receipts",
    label: "Goods receipts",
    icon: PackageCheck,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/landed-costs",
    label: "Landed costs",
    icon: Container,
    anyOf: ["landed_cost.manage"],
  },
  {
    href: "/purchasing/returns",
    label: "Purchase returns",
    icon: Undo2,
    anyOf: ["purchase_return.view"],
  },
  {
    href: "/purchasing/price-lists",
    label: "Price lists",
    icon: Tags,
    anyOf: ["price_list.manage", "price_list.approve"],
  },
  {
    href: "/purchasing/rebates",
    label: "Rebates",
    icon: Percent,
    anyOf: ["rebate.view"],
  },
  {
    href: "/purchasing/claims",
    label: "Claims",
    icon: FileWarning,
    anyOf: ["claim.manage"],
  },
  {
    href: "/purchasing/debit-notes",
    label: "Debit notes",
    icon: FileMinus2,
    anyOf: ["claim.manage", "rebate.view"],
  },
  {
    href: "/purchasing/consignment",
    label: "Consignment",
    icon: PackageOpen,
    anyOf: ["consignment.manage"],
  },
  {
    href: "/purchasing/farm",
    label: "Farm produce",
    icon: Sprout,
    anyOf: ["farm.manage", "farm.collect", "farm.payout"],
  },
  {
    href: "/purchasing/payments",
    label: "Supplier payments",
    icon: HandCoins,
    anyOf: ["supplier_payment.view"],
  },
  {
    href: "/purchasing/invoices",
    label: "Supplier invoices",
    icon: FileText,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/bills",
    label: "Bills and matching",
    icon: Scale,
    anyOf: ["supplier_payment.view"],
  },
  {
    href: "/purchasing/edi",
    label: "Supplier EDI",
    icon: Cable,
    anyOf: ["supplier.edi.view"],
  },
  {
    href: "/purchasing/product-proposals",
    label: "Product proposals",
    icon: PackagePlus,
    anyOf: ["supplier.view"],
  },
  {
    href: "/purchasing/dock",
    label: "Receiving dock",
    icon: CalendarClock,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/compliance-updates",
    label: "Compliance updates",
    icon: ShieldCheck,
    anyOf: ["supplier.view"],
  },
  {
    href: "/purchasing/payment-batches",
    label: "Payment batches",
    icon: Landmark,
    anyOf: ["supplier_payment.view"],
  },
  {
    href: "/purchasing/payables",
    label: "Payables",
    icon: CalendarClock,
    anyOf: ["supplier_payment.view"],
  },
];

export function PurchasingNav() {
  const { permissions } = useSession();
  const tabs = PURCHASING_TABS.filter((tab) =>
    tab.anyOf.some((permission) => permissions.has(permission)),
  );
  return <SectionTabs label="Purchasing" tabs={tabs} />;
}

/** `/purchasing` opens the first part of purchasing the user may see. */
export function PurchasingIndex() {
  const router = useRouter();
  const { permissions } = useSession();
  const first = PURCHASING_TABS.find((tab) =>
    tab.anyOf.some((permission) => permissions.has(permission)),
  );
  useEffect(() => {
    if (first) router.replace(first.href);
  }, [first, router]);
  return <PageSkeleton />;
}
