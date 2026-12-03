import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AttendanceList } from "@/features/hr/attendance";

export const metadata: Metadata = { title: "Attendance" };

export default function Page() {
  return (
    <RequirePermission anyOf={["attendance.view"]}>
      <AttendanceList />
    </RequirePermission>
  );
}
