import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceGroupsList } from "@/features/catalog/price-groups";

export const metadata: Metadata = { title: "Price groups" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <PriceGroupsList />
    </RequirePermission>
  );
}
