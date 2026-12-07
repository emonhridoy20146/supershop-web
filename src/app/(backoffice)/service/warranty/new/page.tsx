import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WarrantyJobNew } from "@/features/service/warranty";

export const metadata: Metadata = { title: "Take in a unit" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ticket.manage"]}>
      <WarrantyJobNew />
    </RequirePermission>
  );
}
