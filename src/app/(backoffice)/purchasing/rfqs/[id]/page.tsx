import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RfqPage } from "@/features/procurement/rfqs";

export const metadata: Metadata = { title: "Request for quotation" };

export default async function Page({ params }: PageProps<"/purchasing/rfqs/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["rfq.manage", "rfq.award"]}>
      <RfqPage id={id} />
    </RequirePermission>
  );
}
