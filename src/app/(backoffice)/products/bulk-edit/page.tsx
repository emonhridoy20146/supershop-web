import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BulkEditGrid } from "@/features/catalog/bulk-edit";

export const metadata: Metadata = { title: "Bulk edit" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.price.update", "product.update"]}>
      <BulkEditGrid />
    </RequirePermission>
  );
}
