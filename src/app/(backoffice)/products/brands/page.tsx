import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BrandsList } from "@/features/catalog/masters";

export const metadata: Metadata = { title: "Brands" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <BrandsList />
    </RequirePermission>
  );
}
