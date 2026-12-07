import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ApprovalRulesList } from "@/features/workflow/rules";

export const metadata: Metadata = { title: "Approval rules" };

export default function Page() {
  return (
    <RequirePermission anyOf={["approval_rule.manage"]}>
      <ApprovalRulesList />
    </RequirePermission>
  );
}
