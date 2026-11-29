import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductNew } from "@/features/catalog/product-form";

export const metadata: Metadata = { title: "Add product" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.create"]}>
      <ProductNew />
    </RequirePermission>
  );
}
