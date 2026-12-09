import type { Metadata } from "next";
import { AssistantChat } from "@/features/assistant/chat";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Ask the assistant" };

export default function Page() {
  return (
    <RequirePermission anyOf={["assistant.use"]}>
      <AssistantChat />
    </RequirePermission>
  );
}
