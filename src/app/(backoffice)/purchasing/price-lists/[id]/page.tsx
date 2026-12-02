import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListPage } from "@/features/procurement/price-lists";

export const metadata: Metadata = { title: "Supplier price list" };

export default async function Page({ params }: PageProps<"/purchasing/price-lists/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["price_list.manage", "price_list.approve"]}>
      <PriceListPage id={id} />
    </RequirePermission>
  );
}
