import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PromotionNew } from "@/features/promotions/promotions";

export const metadata: Metadata = { title: "New promotion" };

export default function Page() {
  return (
    <RequirePermission anyOf={["promotion.manage"]}>
      <PromotionNew />
    </RequirePermission>
  );
}
