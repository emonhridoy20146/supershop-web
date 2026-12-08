import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DisplayPlaysReport } from "@/features/display-ads/plays-report";

export const metadata: Metadata = { title: "Proof of play" };

export default function Page() {
  return (
    <RequirePermission anyOf={["display.manage", "report.sales"]}>
      <DisplayPlaysReport />
    </RequirePermission>
  );
}
