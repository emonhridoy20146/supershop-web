import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceControls } from "@/features/catalog/price-controls";

export const metadata: Metadata = { title: "Price rules" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view", "promotion.view"]}>
      <PriceControls />
    </RequirePermission>
  );
}
