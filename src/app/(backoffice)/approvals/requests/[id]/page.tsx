import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ApprovalRequestPage } from "@/features/workflow/approvals";

export const metadata: Metadata = { title: "Approval request" };

export default async function Page({ params }: PageProps<"/approvals/requests/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["approval.view"]}>
      <ApprovalRequestPage id={id} />
    </RequirePermission>
  );
}
