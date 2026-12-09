import { AssistantNav } from "@/features/assistant/chat";

export default function AssistantLayout({ children }: LayoutProps<"/assistant">) {
  return (
    <>
      <AssistantNav />
      {children}
    </>
  );
}
