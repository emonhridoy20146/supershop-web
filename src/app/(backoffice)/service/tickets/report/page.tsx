import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { StatutoryComplaintReport } from "@/features/service/statutory-report";

export const metadata: Metadata = { title: "Online complaints report" };

export default function Page() {
  return (
    <RequirePermission anyOf={["ticket.view"]}>
      <StatutoryComplaintReport />
    </RequirePermission>
  );
}
