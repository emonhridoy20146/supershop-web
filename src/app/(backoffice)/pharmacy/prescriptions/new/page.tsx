import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PrescriptionNew } from "@/features/pharmacy/screens";

export const metadata: Metadata = { title: "Record a prescription" };

export default function Page() {
  return (
    <RequirePermission anyOf={["pharmacy.dispense"]}>
      <PrescriptionNew />
    </RequirePermission>
  );
}
