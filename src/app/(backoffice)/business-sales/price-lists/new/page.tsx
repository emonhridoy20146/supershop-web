import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListNew } from "@/features/business-sales/price-lists";

export const metadata: Metadata = { title: "New price list" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business_price_list.manage"]}>
      <PriceListNew />
    </RequirePermission>
  );
}
