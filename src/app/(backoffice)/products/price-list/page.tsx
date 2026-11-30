import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceList } from "@/features/catalog/price-list";

export const metadata: Metadata = { title: "Price list" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <PriceList />
    </RequirePermission>
  );
}
