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
    href: "/purchasing/orders",
    group: "Buying",
    label: "Purchase orders",
    icon: ClipboardList,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/receipts",
    group: "Buying",
    label: "Goods receipts",
    icon: PackageCheck,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/payments",
    group: "Paying",
    label: "Supplier payments",
    icon: HandCoins,
    anyOf: ["supplier_payment.view"],
  },
  {
    href: "/purchasing/invoices",
    group: "Paying",
    label: "Supplier invoices",
    icon: FileText,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/returns",
    group: "Buying",
    label: "Purchase returns",
    icon: Undo2,
    anyOf: ["purchase_return.view"],
  },
  {
    href: "/purchasing/requisitions",
    group: "Buying",
    label: "Requisitions",
    icon: ListChecks,
    anyOf: ["requisition.create", "requisition.approve"],
  },
  {
    href: "/purchasing/rfqs",
    group: "Buying",
    label: "RFQs",
    icon: FileQuestion,
    anyOf: ["rfq.manage", "rfq.award"],
  },
  {
    href: "/purchasing/dock",
    group: "Buying",
    label: "Receiving dock",
    icon: CalendarClock,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/asns",
    group: "Buying",
    label: "Shipping notices",
    icon: Truck,
    anyOf: ["grn.view"],
  },
  {
    href: "/purchasing/bills",
    group: "Paying",
    label: "Bills and matching",
    icon: Scale,
    anyOf: ["supplier_payment.view"],
  },
  {
    href: "/purchasing/payables",
    group: "Paying",
    label: "Payables",
    icon: CalendarClock,
    anyOf: ["supplier_payment.view"],
  },
  {
    href: "/purchasing/payment-batches",
    group: "Paying",
    label: "Payment batches",
    icon: Landmark,
    anyOf: ["supplier_payment.view"],
  },
  {
    href: "/purchasing/debit-notes",
    group: "Paying",
    label: "Debit notes",
    icon: FileMinus2,
    anyOf: ["claim.manage", "rebate.view"],
  },
  {
    href: "/purchasing/reorder",
    group: "Planning",
    label: "Reorder suggestions",
    icon: PackageSearch,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/proposals",
    group: "Planning",
    label: "Buyer workbench",
    icon: Sparkles,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/otb",
    group: "Planning",
    label: "Open to buy",
    icon: PiggyBank,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/allocations",
    group: "Planning",
    label: "Allocation plans",
    icon: Split,
    anyOf: ["po.view"],
  },
  {
    href: "/purchasing/price-lists",
    group: "Prices and terms",
    label: "Price lists",
    icon: Tags,
    anyOf: ["price_list.manage", "price_list.approve"],
  },
  {
    href: "/purchasing/rebates",
    group: "Prices and terms",
    label: "Rebates",
    icon: Percent,
    anyOf: ["rebate.view"],
  },
  {
    href: "/purchasing/claims",
    group: "Prices and terms",
    label: "Claims",
    icon: FileWarning,
    anyOf: ["claim.manage"],
  },
  {
    href: "/purchasing/consignment",
    group: "Prices and terms",
    label: "Consignment",
    icon: PackageOpen,
    anyOf: ["consignment.manage"],
  },
  {
    href: "/purchasing/landed-costs",
    group: "Prices and terms",
    label: "Landed costs",
    icon: Container,
    anyOf: ["landed_cost.manage"],
  },
  {
    href: "/purchasing/product-proposals",
    group: "Working with suppliers",
    label: "Product proposals",
    icon: PackagePlus,
    anyOf: ["supplier.view"],
  },
  {
    href: "/purchasing/compliance-updates",
    group: "Working with suppliers",
    label: "Compliance updates",
    icon: ShieldCheck,
    anyOf: ["supplier.view"],
  },
  {
    href: "/purchasing/edi",
    group: "Working with suppliers",
    label: "Supplier EDI",
    icon: Cable,
    anyOf: ["supplier.edi.view"],
  },
  {
    href: "/purchasing/farm",
    group: "Working with suppliers",
    label: "Farm produce",
    icon: Sprout,
    anyOf: ["farm.manage", "farm.collect", "farm.payout"],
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
