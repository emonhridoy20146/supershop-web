import { VatNav } from "@/features/vat/vat-nav";

export default function VatLayout({ children }: LayoutProps<"/vat">) {
  return (
    <>
      <VatNav />
      {children}
    </>
  );
}
