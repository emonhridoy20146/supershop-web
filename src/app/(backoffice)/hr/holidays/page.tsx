import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HolidaysScreen } from "@/features/hr/leave";

export const metadata: Metadata = { title: "Holidays" };

export default function Page() {
  return (
    <RequirePermission anyOf={["leave.view", "roster.view"]}>
      <HolidaysScreen />
    </RequirePermission>
  );
}
