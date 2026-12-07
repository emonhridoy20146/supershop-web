import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListEdit } from "@/features/business-sales/price-lists";

export const metadata: Metadata = { title: "Edit prices" };

export default async function Page({ params }: PageProps<"/business-sales/price-lists/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["business_price_list.manage"]}>
      <PriceListEdit id={id} />
    </RequirePermission>
  );
}
