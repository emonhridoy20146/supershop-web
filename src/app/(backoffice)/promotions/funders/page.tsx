import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PromotionFundersList } from "@/features/promotion-funders/funders";

export const metadata: Metadata = { title: "Promotion funders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["promotion.view"]}>
      <PromotionFundersList />
    </RequirePermission>
  );
}
