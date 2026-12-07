import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SchedulePage } from "@/features/analytics/schedules";

export const metadata: Metadata = { title: "Scheduled email" };

export default async function Page({ params }: PageProps<"/analytics/schedules/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["analytics.manage"]}>
      <SchedulePage id={id} />
    </RequirePermission>
  );
}
