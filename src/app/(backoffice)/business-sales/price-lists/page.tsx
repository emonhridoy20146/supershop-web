import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListsList } from "@/features/business-sales/price-lists";

export const metadata: Metadata = { title: "Price lists" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <PriceListsList />
    </RequirePermission>
  );
}
