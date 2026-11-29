import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CategoriesManager } from "@/features/catalog/categories";

export const metadata: Metadata = { title: "Categories" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <CategoriesManager />
    </RequirePermission>
  );
}
