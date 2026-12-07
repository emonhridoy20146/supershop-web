import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TicketNew } from "@/features/service/tickets";

export const metadata: Metadata = { title: "New ticket" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ticket.manage"]}>
      <TicketNew />
    </RequirePermission>
  );
}
