import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PromotionPage } from "@/features/promotions/promotions";

export const metadata: Metadata = { title: "Promotion" };

export default async function Page({ params }: PageProps<"/promotions/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["promotion.view"]}>
      <PromotionPage id={id} />
    </RequirePermission>
  );
}
