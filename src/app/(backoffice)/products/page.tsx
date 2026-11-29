import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductsList } from "@/features/catalog/products-list";

export const metadata: Metadata = { title: "Products" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <ProductsList />
    </RequirePermission>
  );
}
