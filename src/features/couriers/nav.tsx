"use client";

import { HandCoins, Truck } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const ROOT = "/couriers";
const REMITTANCES = `${ROOT}/remittances`;

const BOOKINGS_TAB: SectionTab = {
  href: ROOT,
  label: "Bookings",
  icon: Truck,
  match: (pathname) => pathname.startsWith(ROOT) && !pathname.startsWith(REMITTANCES),
};

/** INT-03: shown to those who key and post the couriers' cash payouts. */
const REMITTANCES_TAB: SectionTab = { href: REMITTANCES, label: "Remittances", icon: HandCoins };

export function CouriersNav() {
  const { can } = useSession();
  const tabs = [
    ...(can("courier.view") ? [BOOKINGS_TAB] : []),
    ...(can("payment_gateway.reconcile") ? [REMITTANCES_TAB] : []),
  ];
  return <SectionTabs label="Couriers" tabs={tabs} />;
}
