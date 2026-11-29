import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PromotionEdit } from "@/features/promotions/promotions";

export const metadata: Metadata = { title: "Edit promotion" };

export default async function Page({ params }: PageProps<"/promotions/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["promotion.manage"]}>
      <PromotionEdit id={id} />
    </RequirePermission>
  );
}
