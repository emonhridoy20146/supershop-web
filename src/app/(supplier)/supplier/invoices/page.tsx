import type { Metadata } from "next";
import { PortalInvoices } from "@/features/supplier-bills/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Your invoices" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalInvoices />
    </PortalAllowed>
  );
}
