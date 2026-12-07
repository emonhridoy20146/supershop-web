import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DispenseRegister } from "@/features/pharmacy/screens";

export const metadata: Metadata = { title: "Dispensing register" };

export default function Page() {
  return (
    <RequirePermission anyOf={["pharmacy.view"]}>
      <DispenseRegister />
    </RequirePermission>
  );
}
