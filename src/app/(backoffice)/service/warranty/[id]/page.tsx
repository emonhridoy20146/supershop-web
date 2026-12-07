import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { WarrantyJobPage } from "@/features/service/warranty";

export const metadata: Metadata = { title: "Warranty job" };

export default async function Page({ params }: PageProps<"/service/warranty/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["ticket.view"]}>
      <WarrantyJobPage id={id} />
    </RequirePermission>
  );
}
