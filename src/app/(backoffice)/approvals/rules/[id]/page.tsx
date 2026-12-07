import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ApprovalRuleEditor } from "@/features/workflow/rules";

export const metadata: Metadata = { title: "Approval rule" };

export default async function Page({ params }: PageProps<"/approvals/rules/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["approval_rule.manage"]}>
      <ApprovalRuleEditor id={id} />
    </RequirePermission>
  );
}
