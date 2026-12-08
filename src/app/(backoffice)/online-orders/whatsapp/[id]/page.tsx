import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WhatsappConversationPage } from "@/features/whatsapp/inbox";

export const metadata: Metadata = { title: "WhatsApp conversation" };

export default async function Page({ params }: PageProps<"/online-orders/whatsapp/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["order.create"]}>
      <WhatsappConversationPage id={id} />
    </RequirePermission>
  );
}
