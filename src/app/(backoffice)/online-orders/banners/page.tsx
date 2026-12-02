import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { Banners } from "@/features/orders/storefront-setup";

export const metadata: Metadata = { title: "Banners" };

export default function Page() {
  return (
    <RequirePermission anyOf={["storefront.manage"]}>
      <Banners />
    </RequirePermission>
  );
}
