import { CustomersNav } from "@/features/customers/customers-nav";

export default function CustomersLayout({ children }: LayoutProps<"/customers">) {
  return (
    <>
      <CustomersNav />
      {children}
    </>
  );
}
