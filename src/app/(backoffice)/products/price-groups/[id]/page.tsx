import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceGroupPage } from "@/features/catalog/price-group-page";

export const metadata: Metadata = { title: "Price group" };

export default async function Page({ params }: PageProps<"/products/price-groups/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["product.view"]}>
      <PriceGroupPage id={id} />
    </RequirePermission>
  );
}
