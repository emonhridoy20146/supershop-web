import type { Metadata } from "next";
import { PortalDue } from "@/features/supplier-bills/portal";
import { PortalAllowed } from "@/features/supplier-portal/shell";

export const metadata: Metadata = { title: "Due to you" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalDue />
    </PortalAllowed>
  );
}
