import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductProposalsList } from "@/features/supplier-proposals/staff";

export const metadata: Metadata = { title: "Product proposals" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier.view"]}>
      <ProductProposalsList />
    </RequirePermission>
  );
}
