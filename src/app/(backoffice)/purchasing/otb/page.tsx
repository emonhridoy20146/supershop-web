import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OtbBudgets } from "@/features/purchasing/otb";

export const metadata: Metadata = { title: "Open to buy" };

export default function Page() {
  return (
    <RequirePermission anyOf={["po.view"]}>
      <OtbBudgets />
    </RequirePermission>
  );
}
