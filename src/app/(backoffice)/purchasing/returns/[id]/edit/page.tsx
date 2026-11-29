import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseReturnEdit } from "@/features/purchasing/purchase-returns";

export const metadata: Metadata = { title: "Edit purchase return" };

export default async function Page({ params }: PageProps<"/purchasing/returns/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["purchase_return.create"]}>
      <PurchaseReturnEdit id={id} />
    </RequirePermission>
  );
}
