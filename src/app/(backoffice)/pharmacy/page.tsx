import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PrescriptionsList } from "@/features/pharmacy/screens";

export const metadata: Metadata = { title: "Prescriptions" };

export default function Page() {
  return (
    <RequirePermission anyOf={["pharmacy.view"]}>
      <PrescriptionsList />
    </RequirePermission>
  );
}
