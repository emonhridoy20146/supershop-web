import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SchemeNew } from "@/features/hr/commissions";

export const metadata: Metadata = { title: "New commission scheme" };

export default function Page() {
  return (
    <RequirePermission anyOf={["commission.manage"]}>
      <SchemeNew />
    </RequirePermission>
  );
}
