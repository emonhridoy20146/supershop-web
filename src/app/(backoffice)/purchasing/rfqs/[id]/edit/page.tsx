import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RfqEdit } from "@/features/procurement/rfqs";

export const metadata: Metadata = { title: "Change RFQ" };

export default async function Page({ params }: PageProps<"/purchasing/rfqs/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["rfq.manage"]}>
      <RfqEdit id={id} />
    </RequirePermission>
  );
}
