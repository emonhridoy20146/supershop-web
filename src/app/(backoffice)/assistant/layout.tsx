import { AssistantNav } from "@/features/assistant/assistant-nav";

export default function AssistantLayout({ children }: LayoutProps<"/assistant">) {
  return (
    <>
      <AssistantNav />
      {children}
    </>
  );
}
