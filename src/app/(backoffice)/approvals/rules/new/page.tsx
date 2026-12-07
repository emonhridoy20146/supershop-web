import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ApprovalRuleEditor } from "@/features/workflow/rules";

export const metadata: Metadata = { title: "New approval rule" };

export default function Page() {
  return (
    <RequirePermission anyOf={["approval_rule.manage"]}>
      <ApprovalRuleEditor />
    </RequirePermission>
  );
}
