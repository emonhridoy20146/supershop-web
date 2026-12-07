import type { Metadata } from "next";
import { MyTicketNew } from "@/features/service/customer";

export const metadata: Metadata = { title: "Ask for help" };

export default function Page() {
  return <MyTicketNew />;
}
