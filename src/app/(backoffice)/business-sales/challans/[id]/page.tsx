import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ChallanPage } from "@/features/business-sales/challans";

export const metadata: Metadata = { title: "Challan" };

export default async function Page({ params }: PageProps<"/business-sales/challans/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <ChallanPage id={id} />
    </RequirePermission>
  );
}
