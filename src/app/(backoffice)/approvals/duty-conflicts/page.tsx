import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DutyConflicts } from "@/features/workflow/rules";
import { SelfApprovals } from "@/features/workflow/self-approvals";

export const metadata: Metadata = { title: "Duty conflicts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["approval_rule.manage"]}>
      <DutyConflicts />
      <SelfApprovals />
    </RequirePermission>
  );
}
