import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PrescriptionPage } from "@/features/pharmacy/screens";

export const metadata: Metadata = { title: "Prescription" };

export default async function Page({ params }: PageProps<"/pharmacy/prescriptions/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["pharmacy.view"]}>
      <PrescriptionPage id={id} />
    </RequirePermission>
  );
}
