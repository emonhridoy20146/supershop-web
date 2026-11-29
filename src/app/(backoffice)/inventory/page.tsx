import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { StockList } from "@/features/inventory/stock-list";

export const metadata: Metadata = { title: "Stock" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <StockList />
    </RequirePermission>
  );
}
