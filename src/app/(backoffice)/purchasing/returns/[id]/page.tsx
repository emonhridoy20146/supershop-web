import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseReturnPage } from "@/features/purchasing/purchase-returns";

export const metadata: Metadata = { title: "Purchase return" };

export default async function Page({ params }: PageProps<"/purchasing/returns/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["purchase_return.view"]}>
      <PurchaseReturnPage id={id} />
    </RequirePermission>
  );
}
