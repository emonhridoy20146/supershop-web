import type { Metadata } from "next";
import { MyTicketPage } from "@/features/service/customer";

export const metadata: Metadata = { title: "Help request" };

export default async function Page({ params }: PageProps<"/my-account/requests/[id]">) {
  const { id } = await params;
  return <MyTicketPage id={id} />;
}
