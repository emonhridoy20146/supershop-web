import type { Metadata } from "next";
import { PortalAllowed } from "@/features/supplier-portal/shell";
import { PortalPayments } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Payments" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalPayments />
    </PortalAllowed>
  );
}
