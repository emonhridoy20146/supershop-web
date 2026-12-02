import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FeaturedProducts } from "@/features/orders/storefront-setup";

export const metadata: Metadata = { title: "Featured products" };

export default function Page() {
  return (
    <RequirePermission anyOf={["storefront.manage"]}>
      <FeaturedProducts />
    </RequirePermission>
  );
}
