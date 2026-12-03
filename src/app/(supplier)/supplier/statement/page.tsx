import type { Metadata } from "next";
import { PortalAllowed } from "@/features/supplier-portal/shell";
import { PortalStatement } from "@/features/supplier-portal/pages";

export const metadata: Metadata = { title: "Statement" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.finance">
      <PortalStatement />
    </PortalAllowed>
  );
}
