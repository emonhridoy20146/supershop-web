import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WarrantyJobsList } from "@/features/service/warranty";

export const metadata: Metadata = { title: "Warranty service" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ticket.view"]}>
      <WarrantyJobsList />
    </RequirePermission>
  );
}
