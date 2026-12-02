import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListsList } from "@/features/procurement/price-lists";

export const metadata: Metadata = { title: "Supplier price lists" };

export default function Page() {
  return (
    <RequirePermission anyOf={["price_list.manage", "price_list.approve"]}>
      <PriceListsList />
    </RequirePermission>
  );
}
