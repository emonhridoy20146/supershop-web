import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SchemePage } from "@/features/hr/commissions";

export const metadata: Metadata = { title: "Commission scheme" };

export default async function Page({ params }: PageProps<"/hr/commissions/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["commission.view"]}>
      <SchemePage id={id} />
    </RequirePermission>
  );
}
