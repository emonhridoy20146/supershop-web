"use client";

import {
  ArrowDownToLine,
  Car,
  ClipboardCheck,
  ClipboardList,
  Grid3x3,
  RefreshCcw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { EmptyState } from "@/components/states";
import { useSession } from "@/features/auth/session";

export const WAREHOUSE_TABS: readonly (SectionTab & { anyOf: readonly string[] })[] = [
  {
    href: "/warehouse/putaway",
    group: "Daily work",
    label: "Put-away",
    icon: ArrowDownToLine,
    anyOf: ["warehouse.view"],
  },
  {
    href: "/warehouse/picking",
    group: "Daily work",
    label: "Picking",
    icon: ClipboardList,
    anyOf: ["warehouse.view"],
  },
  {
    href: "/warehouse/shipments",
    group: "Daily work",
    label: "Shipments",
    icon: Truck,
    anyOf: ["shipment.dispatch", "shipment.receive"],
  },
  {
    href: "/warehouse/replenishment",
    group: "Daily work",
    label: "Replenishment",
    icon: RefreshCcw,
    anyOf: ["replenishment.request", "replenishment.approve"],
  },
  {
    href: "/warehouse/count-plans",
    group: "Daily work",
    label: "Cycle counts",
    icon: ClipboardCheck,
    anyOf: ["warehouse.view"],
  },
  {
    href: "/warehouse/quality",
    group: "Daily work",
    label: "Quality",
    icon: ShieldCheck,
    anyOf: ["warehouse.view"],
  },
  {
    href: "/warehouse/bins",
    group: "Set-up",
    label: "Bins",
    icon: Grid3x3,
    anyOf: ["warehouse.view"],
  },
  {
    href: "/warehouse/vehicles",
    group: "Set-up",
    label: "Vehicles",
    icon: Car,
    anyOf: ["vehicle.manage", "shipment.dispatch"],
  },
];

/** The tabs this person may open, in order. */
export function warehouseTabsFor(has: (permission: string) => boolean) {
  return WAREHOUSE_TABS.filter((tab) => tab.anyOf.some((permission) => has(permission)));
}

/** The warehouse's sections (WMS-01…09): stores see only replenishment and shipments. */
export function WarehouseNav() {
  const { permissions } = useSession();
  return (
    <SectionTabs
      label="Warehouse"
      tabs={warehouseTabsFor((permission) => permissions.has(permission))}
    />
  );
}

/** `/warehouse`: opens the first section this person may use. */
export function WarehouseIndex() {
  const { permissions } = useSession();
  const router = useRouter();
  const first = warehouseTabsFor((permission) => permissions.has(permission))[0];
  useEffect(() => {
    if (first) router.replace(first.href);
  }, [first, router]);
  return first ? null : (
    <EmptyState
      icon={Truck}
      title="No warehouse work for you"
      description="Your roles have no warehouse sections. Ask the owner if you should."
      as="h1"
    />
  );
}
