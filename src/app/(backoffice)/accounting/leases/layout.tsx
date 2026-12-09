import { LeasesNav } from "@/features/finance/leases-nav";

export default function LeasesLayout({ children }: LayoutProps<"/accounting/leases">) {
  return (
    <>
      <LeasesNav />
      {children}
    </>
  );
}
