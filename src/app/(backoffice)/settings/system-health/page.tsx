import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SystemHealth } from "@/features/system/health";

export const metadata: Metadata = { title: "System health" };

export default function Page() {
  return (
    <RequirePermission anyOf={["system.health.view"]}>
      <SystemHealth />
    </RequirePermission>
  );
}
