import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderProposalsList } from "@/features/purchasing/proposals";

export const metadata: Metadata = { title: "Buyer workbench" };

export default function Page() {
  return (
    <RequirePermission anyOf={["po.view"]}>
      <OrderProposalsList />
    </RequirePermission>
  );
}
