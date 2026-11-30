import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SalesList } from "@/features/sales/sales-list";

export const metadata: Metadata = { title: "Sales" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sale.view"]}>
      <SalesList />
    </RequirePermission>
  );
}
