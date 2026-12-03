import type { Metadata } from "next";
import { PortalAllowed } from "@/features/supplier-portal/shell";
import { PortalUsers } from "@/features/supplier-portal/users";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return (
    <PortalAllowed permission="supplier_portal.users">
      <PortalUsers />
    </PortalAllowed>
  );
}
