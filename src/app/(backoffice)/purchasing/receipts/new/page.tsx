import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { GoodsReceiptNew } from "@/features/purchasing/goods-receipt-form";

export const metadata: Metadata = { title: "Receive goods" };

export default async function Page({ searchParams }: PageProps<"/purchasing/receipts/new">) {
  const { order } = await searchParams;
  return (
    <RequirePermission anyOf={["grn.create"]}>
      <GoodsReceiptNew orderId={typeof order === "string" && order ? order : null} />
    </RequirePermission>
  );
}
