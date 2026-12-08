import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderProposalPage } from "@/features/purchasing/proposal-page";

export const metadata: Metadata = { title: "Order proposal" };

export default async function Page({ params }: PageProps<"/purchasing/proposals/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["po.view"]}>
      <OrderProposalPage id={id} />
    </RequirePermission>
  );
}
