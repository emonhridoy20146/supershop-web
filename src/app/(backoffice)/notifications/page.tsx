import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { NotificationCentre } from "@/features/notifications/notification-centre";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <RequirePermission anyOf={["notification.view"]}>
      <NotificationCentre />
    </RequirePermission>
  );
}
