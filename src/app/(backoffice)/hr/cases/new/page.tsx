import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HrCaseNew } from "@/features/hr/compliance";

export const metadata: Metadata = { title: "Record a complaint" };

export default function Page() {
  return (
    <RequirePermission anyOf={["hr.case.manage"]}>
      <HrCaseNew />
    </RequirePermission>
  );
}
