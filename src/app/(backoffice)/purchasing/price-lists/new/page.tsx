import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PriceListForm } from "@/features/procurement/price-lists";

export const metadata: Metadata = { title: "New supplier price list" };

export default function Page() {
  return (
    <RequirePermission anyOf={["price_list.manage"]}>
      <PriceListForm list={null} />
    </RequirePermission>
  );
}
