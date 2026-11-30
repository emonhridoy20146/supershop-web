import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { NotificationCentre } from "@/features/notifications/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <RequirePermission anyOf={["notification.view"]}>
      <NotificationCentre />
    </RequirePermission>
  );
}
