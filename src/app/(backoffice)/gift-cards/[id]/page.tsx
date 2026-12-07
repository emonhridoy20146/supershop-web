import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { GiftCardPage } from "@/features/stored-value/gift-cards";

export const metadata: Metadata = { title: "Gift card" };

export default async function Page({ params }: PageProps<"/gift-cards/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["gift_card.view"]}>
      <GiftCardPage id={id} />
    </RequirePermission>
  );
}
