import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WhatsappInbox } from "@/features/whatsapp/inbox";

export const metadata: Metadata = { title: "WhatsApp orders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.create"]}>
      <WhatsappInbox />
    </RequirePermission>
  );
}
