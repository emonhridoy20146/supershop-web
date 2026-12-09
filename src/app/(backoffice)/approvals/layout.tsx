import { ApprovalsNav } from "@/features/workflow/approvals-nav";

export default function ApprovalsLayout({ children }: LayoutProps<"/approvals">) {
  return (
    <>
      <ApprovalsNav />
      {children}
    </>
  );
}
