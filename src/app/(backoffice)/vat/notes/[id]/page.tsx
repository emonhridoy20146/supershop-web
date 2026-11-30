import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VatNotePage } from "@/features/vat/notes";

export const metadata: Metadata = { title: "VAT note" };

export default async function Page({ params }: PageProps<"/vat/notes/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <VatNotePage id={id} />
    </RequirePermission>
  );
}
