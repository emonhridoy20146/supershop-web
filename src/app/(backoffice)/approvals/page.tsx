import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ApprovalInbox } from "@/features/notifications/approvals";

export const metadata: Metadata = { title: "Approvals" };

export default function Page() {
  return (
    <RequirePermission anyOf={["notification.view"]}>
      <ApprovalInbox />
    </RequirePermission>
  );
}
