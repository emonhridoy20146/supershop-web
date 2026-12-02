import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AsnsList } from "@/features/procurement/collaboration";

export const metadata: Metadata = { title: "Shipping notices" };

export default function Page() {
  return (
    <RequirePermission anyOf={["grn.view"]}>
      <AsnsList />
    </RequirePermission>
  );
}
