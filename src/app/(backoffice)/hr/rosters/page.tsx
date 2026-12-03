import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RosterPlanner } from "@/features/hr/roster";

export const metadata: Metadata = { title: "Rosters" };

export default function Page() {
  return (
    <RequirePermission anyOf={["roster.view"]}>
      <RosterPlanner />
    </RequirePermission>
  );
}
