import type { Metadata } from "next";
import { PortalAllowed } from "@/features/supplier-portal/shell";
import { PortalDeliveries } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "Shipping notices" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.asn">
      <PortalDeliveries />
    </PortalAllowed>
  );
}
