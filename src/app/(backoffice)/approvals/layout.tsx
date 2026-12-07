import { ApprovalsNav } from "@/features/workflow/approvals";

export default function ApprovalsLayout({ children }: LayoutProps<"/approvals">) {
  return (
    <>
      <ApprovalsNav />
      {children}
    </>
  );
}
