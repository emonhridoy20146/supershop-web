import type { Metadata } from "next";
import { StoreCartPage } from "@/features/store/cart-page";

export const metadata: Metadata = { title: "Cart" };

/** PUBLIC: the cart, kept in the browser until the customer signs in (ONL-02). */
export default function Page() {
  return <StoreCartPage />;
}
