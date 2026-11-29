import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseReturnNew } from "@/features/purchasing/purchase-returns";

export const metadata: Metadata = { title: "New purchase return" };

export default async function Page({ searchParams }: PageProps<"/purchasing/returns/new">) {
  const { receipt } = await searchParams;
  return (
    <RequirePermission anyOf={["purchase_return.create"]}>
      <PurchaseReturnNew receiptId={typeof receipt === "string" && receipt ? receipt : null} />
    </RequirePermission>
  );
}
