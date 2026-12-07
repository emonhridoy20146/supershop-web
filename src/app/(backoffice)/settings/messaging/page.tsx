import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { MessagingSettings } from "@/features/messaging/setup";

export const metadata: Metadata = { title: "Messaging" };

export default function Page() {
  return (
    <RequirePermission anyOf={["integration.manage"]}>
      <MessagingSettings />
    </RequirePermission>
  );
}
