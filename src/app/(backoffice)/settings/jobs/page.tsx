import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BackgroundJobs } from "@/features/settings/jobs";

export const metadata: Metadata = { title: "Background jobs" };

export default function Page() {
  return (
    <RequirePermission anyOf={["job.view"]}>
      <BackgroundJobs />
    </RequirePermission>
  );
}
