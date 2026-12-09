import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { GoodsReceiptPage } from "@/features/purchasing/goods-receipt-page";

export const metadata: Metadata = { title: "Goods receipt" };

export default async function Page({ params }: PageProps<"/purchasing/receipts/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["grn.view"]}>
      <GoodsReceiptPage id={id} />
    </RequirePermission>
  );
}
