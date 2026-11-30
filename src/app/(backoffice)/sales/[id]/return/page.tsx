import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SaleReturnNew } from "@/features/sales/sale-return";

export const metadata: Metadata = { title: "Return items" };

export default async function Page({ params }: PageProps<"/sales/[id]/return">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["sale.return"]}>
      <SaleReturnNew saleId={id} />
    </RequirePermission>
  );
}
