import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ApprovalRequestsList } from "@/features/workflow/approvals";

export const metadata: Metadata = { title: "Approval requests" };

export default function Page() {
  return (
    <RequirePermission anyOf={["approval.view"]}>
      <ApprovalRequestsList />
    </RequirePermission>
  );
}
