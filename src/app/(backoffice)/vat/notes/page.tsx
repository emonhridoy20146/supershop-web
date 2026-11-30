import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VatNotes } from "@/features/vat/notes";

export const metadata: Metadata = { title: "Credit and debit notes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <VatNotes />
    </RequirePermission>
  );
}
