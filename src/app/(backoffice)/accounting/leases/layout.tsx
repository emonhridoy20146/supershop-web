import { LeasesNav } from "@/features/finance/leases";

export default function LeasesLayout({ children }: LayoutProps<"/accounting/leases">) {
  return (
    <>
      <LeasesNav />
      {children}
    </>
  );
}
