import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { StockCard } from "@/features/inventory/stock-card";

export const metadata: Metadata = { title: "Stock card" };

export default async function Page({ params }: PageProps<"/inventory/stock/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <StockCard variantId={id} />
    </RequirePermission>
  );
}
