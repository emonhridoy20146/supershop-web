import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { GoodsReceiptEdit } from "@/features/purchasing/goods-receipt-form";

export const metadata: Metadata = { title: "Edit goods receipt" };

export default async function Page({ params }: PageProps<"/purchasing/receipts/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["grn.create"]}>
      <GoodsReceiptEdit id={id} />
    </RequirePermission>
  );
}
