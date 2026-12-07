import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListPage } from "@/features/business-sales/price-lists";

export const metadata: Metadata = { title: "Price list" };

export default async function Page({ params }: PageProps<"/business-sales/price-lists/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <PriceListPage id={id} />
    </RequirePermission>
  );
}
