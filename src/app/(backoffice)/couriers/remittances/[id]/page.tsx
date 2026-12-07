import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RemittancePage } from "@/features/couriers/remittances";

export const metadata: Metadata = { title: "Courier remittance" };

export default async function Page({ params }: PageProps<"/couriers/remittances/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["payment_gateway.reconcile"]}>
      <RemittancePage id={id} />
    </RequirePermission>
  );
}
