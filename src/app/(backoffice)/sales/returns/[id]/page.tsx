import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SaleReturnPage } from "@/features/sales/sale-return";

export const metadata: Metadata = { title: "Return" };

export default async function Page({ params }: PageProps<"/sales/returns/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["sale.view", "sale.return"]}>
      <SaleReturnPage id={id} />
    </RequirePermission>
  );
}
