import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CommitteeScreen } from "@/features/hr/compliance";

export const metadata: Metadata = { title: "Complaints committee" };

export default function Page() {
  return (
    <RequirePermission anyOf={["employee.view", "hr.case.manage"]}>
      <CommitteeScreen />
    </RequirePermission>
  );
}
