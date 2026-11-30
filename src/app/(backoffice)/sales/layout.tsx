import { SalesNav } from "@/features/sales/sales-nav";

export default function SalesLayout({ children }: LayoutProps<"/sales">) {
  return (
    <>
      <SalesNav />
      {children}
    </>
  );
}
