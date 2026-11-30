import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SalesRegister } from "@/features/vat/registers";

export const metadata: Metadata = { title: "Sales register" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <SalesRegister />
    </RequirePermission>
  );
}
