import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DebitNotePage } from "@/features/procurement/debit-notes";

export const metadata: Metadata = { title: "Debit note" };

export default async function Page({ params }: PageProps<"/purchasing/debit-notes/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["claim.manage", "rebate.view"]}>
      <DebitNotePage id={id} />
    </RequirePermission>
  );
}
