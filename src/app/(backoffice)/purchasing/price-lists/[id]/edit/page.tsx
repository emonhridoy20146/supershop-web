import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListEdit } from "@/features/procurement/price-lists";

export const metadata: Metadata = { title: "Change supplier price list" };

export default async function Page({ params }: PageProps<"/purchasing/price-lists/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["price_list.manage"]}>
      <PriceListEdit id={id} />
    </RequirePermission>
  );
}
