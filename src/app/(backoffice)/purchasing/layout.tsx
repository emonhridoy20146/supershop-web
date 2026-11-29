import { PurchasingNav } from "@/features/purchasing/purchasing-nav";

export default function PurchasingLayout({ children }: LayoutProps<"/purchasing">) {
  return (
    <>
      <PurchasingNav />
      {children}
    </>
  );
}
