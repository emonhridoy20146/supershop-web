import { CreditNav } from "@/features/credit/credit-nav";

export default function CreditLayout({ children }: LayoutProps<"/credit">) {
  return (
    <>
      <CreditNav />
      {children}
    </>
  );
}
