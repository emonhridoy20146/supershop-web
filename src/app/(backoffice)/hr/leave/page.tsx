import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LeaveRequestsList } from "@/features/hr/leave";

export const metadata: Metadata = { title: "Leave" };

export default function Page() {
  return (
    <RequirePermission anyOf={["leave.view"]}>
      <LeaveRequestsList />
    </RequirePermission>
  );
}
