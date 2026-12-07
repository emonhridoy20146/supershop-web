import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SellGiftCards } from "@/features/stored-value/sell";

export const metadata: Metadata = { title: "Sell gift cards" };

export default function Page() {
  return (
    <RequirePermission anyOf={["gift_card.sell"]}>
      <SellGiftCards />
    </RequirePermission>
  );
}
