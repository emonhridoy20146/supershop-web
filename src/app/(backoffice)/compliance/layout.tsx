import { ComplianceNav } from "@/features/compliance/registers";

export default function ComplianceLayout({ children }: LayoutProps<"/compliance">) {
  return (
    <>
      <ComplianceNav />
      {children}
    </>
  );
}
