import { CashNav } from "@/features/cash/cash-nav";

export default function CashLayout({ children }: LayoutProps<"/cash">) {
  return (
    <>
      <CashNav />
      {children}
    </>
  );
}
