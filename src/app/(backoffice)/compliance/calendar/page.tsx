import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FilingCalendar } from "@/features/compliance/work";

export const metadata: Metadata = { title: "Filing calendar" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <FilingCalendar />
    </RequirePermission>
  );
}
