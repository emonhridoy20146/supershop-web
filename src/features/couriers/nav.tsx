"use client";

import { HandCoins, MapPin, Truck } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
import { useSession } from "@/features/auth/session";

const ROOT = "/couriers";
const REMITTANCES = `${ROOT}/remittances`;
const LOCATIONS = `${ROOT}/locations`;

const BOOKINGS_TAB: SectionTab = {
  href: ROOT,
  label: "Bookings",
  icon: Truck,
  match: (pathname) =>
    pathname.startsWith(ROOT) &&
    !pathname.startsWith(REMITTANCES) &&
    !pathname.startsWith(LOCATIONS),
};

/** INT-14 (D-215): each courier's city, zone and area ids mapped to our places. */
const LOCATIONS_TAB: SectionTab = { href: LOCATIONS, label: "Locations", icon: MapPin };

/** INT-03: shown to those who key and post the couriers' cash payouts. */
const REMITTANCES_TAB: SectionTab = { href: REMITTANCES, label: "Remittances", icon: HandCoins };

export function CouriersNav() {
  const { can } = useSession();
  const tabs = [
    ...(can("courier.view") ? [BOOKINGS_TAB, LOCATIONS_TAB] : []),
    ...(can("payment_gateway.reconcile") ? [REMITTANCES_TAB] : []),
  ];
  return <SectionTabs label="Couriers" tabs={tabs} />;
}
