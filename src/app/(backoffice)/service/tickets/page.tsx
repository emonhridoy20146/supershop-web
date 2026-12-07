import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TicketsList } from "@/features/service/tickets";

export const metadata: Metadata = { title: "Tickets" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ticket.view"]}>
      <TicketsList />
    </RequirePermission>
  );
}
