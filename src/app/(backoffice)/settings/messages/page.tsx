import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { MessageLogScreen } from "@/features/messaging/message-log";

export const metadata: Metadata = { title: "Message log" };

export default function Page() {
  return (
    <RequirePermission anyOf={["message.view"]}>
      <MessageLogScreen />
    </RequirePermission>
  );
}
