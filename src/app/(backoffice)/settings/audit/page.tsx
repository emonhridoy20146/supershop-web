import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AuditLog } from "@/features/settings/audit-log";

export const metadata: Metadata = { title: "Audit log" };

export default function Page() {
  return (
    <RequirePermission anyOf={["audit.view"]}>
      <AuditLog />
    </RequirePermission>
  );
}
