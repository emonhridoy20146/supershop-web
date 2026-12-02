import type { Metadata } from "next";
import { StoreOrderPage } from "@/features/store/order-page";

export const metadata: Metadata = { title: "Your order" };

export default async function Page({ params }: PageProps<"/orders/[id]">) {
  const { id } = await params;
  return <StoreOrderPage id={id} />;
}
