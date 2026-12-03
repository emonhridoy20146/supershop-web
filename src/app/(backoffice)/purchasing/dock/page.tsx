import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DockBoard } from "@/features/supplier-proposals/staff";

export const metadata: Metadata = { title: "Receiving dock" };

export default function Page() {
  return (
    <RequirePermission anyOf={["grn.view"]}>
      <DockBoard />
    </RequirePermission>
  );
}
