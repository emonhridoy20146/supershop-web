import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DestructionNew } from "@/features/inventory/destructions";

export const metadata: Metadata = { title: "Record destruction" };

export default function Page() {
  return (
    <RequirePermission anyOf={["destruction.create"]}>
      <DestructionNew />
    </RequirePermission>
  );
}
