import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TicketPage } from "@/features/service/tickets";

export const metadata: Metadata = { title: "Ticket" };

export default async function Page({ params }: PageProps<"/service/tickets/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["ticket.view"]}>
      <TicketPage id={id} />
    </RequirePermission>
  );
}
