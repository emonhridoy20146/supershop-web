import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceChangesList } from "@/features/catalog/price-changes";

export const metadata: Metadata = { title: "Price changes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <PriceChangesList />
    </RequirePermission>
  );
}
