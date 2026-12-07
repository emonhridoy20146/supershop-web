import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { GiftCardSalePage } from "@/features/stored-value/sell";

export const metadata: Metadata = { title: "Gift card sale" };

export default async function Page({ params }: PageProps<"/gift-cards/sales/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["gift_card.view"]}>
      <GiftCardSalePage id={id} />
    </RequirePermission>
  );
}
