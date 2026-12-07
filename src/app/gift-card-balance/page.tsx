import type { Metadata } from "next";
import { PublicGiftCardBalance } from "@/features/stored-value/public-balance";

export const metadata: Metadata = { title: "Gift card balance" };

/** PUBLIC (06 §3, D-169): a card holder checks the balance with the card's number. */
export default function Page() {
  return <PublicGiftCardBalance />;
}
