import { HrNav } from "@/features/hr/employees";

export default function HrLayout({ children }: LayoutProps<"/hr">) {
  return (
    <>
      <HrNav />
      {children}
    </>
  );
}
