import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DesktopCounters } from "@/features/desktop-sync/desktop-counters";

export const metadata: Metadata = { title: "Desktop counters" };

export default function Page() {
  return (
    <RequirePermission anyOf={["terminal.view"]}>
      <DesktopCounters />
    </RequirePermission>
  );
}
