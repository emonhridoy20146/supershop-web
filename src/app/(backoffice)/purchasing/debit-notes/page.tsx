import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DebitNotesList } from "@/features/procurement/debit-notes";

export const metadata: Metadata = { title: "Debit notes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["claim.manage", "rebate.view"]}>
      <DebitNotesList />
    </RequirePermission>
  );
}
