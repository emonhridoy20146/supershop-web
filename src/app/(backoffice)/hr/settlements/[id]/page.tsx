import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SettlementPage } from "@/features/hr/settlements";

export const metadata: Metadata = { title: "Final settlement" };

export default async function Page({ params }: PageProps<"/hr/settlements/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["payroll.view"]}>
      <SettlementPage id={id} />
    </RequirePermission>
  );
}
