import type { Metadata } from "next";
import { AssistantConversations } from "@/features/assistant/conversations";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Assistant conversations" };

export default function Page() {
  return (
    <RequirePermission anyOf={["assistant.use"]}>
      <AssistantConversations />
    </RequirePermission>
  );
}
