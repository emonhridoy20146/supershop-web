import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PromotionsList } from "@/features/promotions/promotions";

export const metadata: Metadata = { title: "Promotions" };

export default function Page() {
  return (
    <RequirePermission anyOf={["promotion.view"]}>
      <PromotionsList />
    </RequirePermission>
  );
}
