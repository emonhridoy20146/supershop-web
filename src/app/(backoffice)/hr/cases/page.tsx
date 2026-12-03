import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HrCasesList } from "@/features/hr/compliance";

export const metadata: Metadata = { title: "Complaints" };

export default function Page() {
  return (
    <RequirePermission anyOf={["hr.case.manage"]}>
      <HrCasesList />
    </RequirePermission>
  );
}
