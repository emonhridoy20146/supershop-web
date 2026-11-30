import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SaleReturnsList } from "@/features/sales/sale-return";

export const metadata: Metadata = { title: "Returns" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sale.view", "sale.return"]}>
      <SaleReturnsList />
    </RequirePermission>
  );
}
