import type { Metadata } from "next";
import { PortalSellThrough } from "@/features/supplier-portal/insights";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Sell-through" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.insights">
      <PortalSellThrough />
    </PortalAllowed>
  );
}
