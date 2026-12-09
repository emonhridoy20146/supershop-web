import type { Metadata } from "next";
import { AssistantConversation } from "@/features/assistant/chat";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Assistant conversation" };

export default async function Page({ params }: PageProps<"/assistant/conversations/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["assistant.use"]}>
      <AssistantConversation id={id} />
    </RequirePermission>
  );
}
