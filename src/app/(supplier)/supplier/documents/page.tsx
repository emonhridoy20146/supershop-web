import type { Metadata } from "next";
import { PortalAllowed } from "@/features/supplier-portal/shell";
import { PortalDocuments } from "@/features/supplier-portal/collaboration";

export const metadata: Metadata = { title: "Documents" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.documents">
      <PortalDocuments />
    </PortalAllowed>
  );
}
