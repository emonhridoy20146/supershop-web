import { BusinessSalesNav } from "@/features/business-sales/nav";

export default function BusinessSalesLayout({ children }: LayoutProps<"/business-sales">) {
  return (
    <>
      <BusinessSalesNav />
      {children}
    </>
  );
}
