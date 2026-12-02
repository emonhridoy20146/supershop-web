import type { Metadata } from "next";
import { StoreCheckout } from "@/features/store/checkout";

export const metadata: Metadata = { title: "Checkout" };

export default function Page() {
  return <StoreCheckout />;
}
