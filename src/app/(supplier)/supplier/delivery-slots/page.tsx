import type { Metadata } from "next";
import { PortalDeliverySlots } from "@/features/supplier-proposals/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Delivery slots" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.asn">
      <PortalDeliverySlots />
    </PortalAllowed>
  );
}
