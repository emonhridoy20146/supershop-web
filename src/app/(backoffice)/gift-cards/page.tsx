import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { GiftCardsList } from "@/features/stored-value/gift-cards";

export const metadata: Metadata = { title: "Gift cards" };

export default function Page() {
  return (
    <RequirePermission anyOf={["gift_card.view"]}>
      <GiftCardsList />
    </RequirePermission>
  );
}
