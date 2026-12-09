import { ComplianceNav } from "@/features/compliance/compliance-nav";

export default function ComplianceLayout({ children }: LayoutProps<"/compliance">) {
  return (
    <>
      <ComplianceNav />
      {children}
    </>
  );
}
