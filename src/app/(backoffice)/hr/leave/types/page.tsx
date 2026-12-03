import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LeaveTypesScreen } from "@/features/hr/leave";

export const metadata: Metadata = { title: "Kinds of leave" };

export default function Page() {
  return (
    <RequirePermission anyOf={["leave.view"]}>
      <LeaveTypesScreen />
    </RequirePermission>
  );
}
