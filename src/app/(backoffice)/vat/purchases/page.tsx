import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseRegister } from "@/features/vat/registers";

export const metadata: Metadata = { title: "Purchase register" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <PurchaseRegister />
    </RequirePermission>
  );
}
