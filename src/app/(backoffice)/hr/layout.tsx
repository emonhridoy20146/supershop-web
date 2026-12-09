import { HrNav } from "@/features/hr/hr-nav";

export default function HrLayout({ children }: LayoutProps<"/hr">) {
  return (
    <>
      <HrNav />
      {children}
    </>
  );
}
