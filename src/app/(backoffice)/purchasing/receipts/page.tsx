import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { GoodsReceiptsList } from "@/features/purchasing/goods-receipts";

export const metadata: Metadata = { title: "Goods receipts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["grn.view"]}>
      <GoodsReceiptsList />
    </RequirePermission>
  );
}
